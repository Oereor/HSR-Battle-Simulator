"""Decode indexed local frames while preserving source presentation timestamps."""

import argparse
import bisect
from fractions import Fraction
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys


def atoms(file, start, end):
    file.seek(start)
    while file.tell() + 8 <= end:
        offset = file.tell()
        size, name = struct.unpack(">I4s", file.read(8))
        if size == 1:
            size = struct.unpack(">Q", file.read(8))[0]
        next_offset = offset + size if size else end
        if next_offset <= file.tell() or next_offset > end:
            raise ValueError(f"Invalid MP4 {name!r} atom at {offset}")
        yield name, file.tell(), next_offset
        file.seek(next_offset)


def children(file, parent):
    return {name: (start, end) for name, start, end in atoms(file, *parent)}


def clock(file, location):
    file.seek(location[0])
    version = file.read(4)[0]
    file.seek(16 if version else 8, 1)
    return struct.unpack(">IQ" if version else ">II", file.read(12 if version else 8))


def table(file, location, signed=False):
    file.seek(location[0])
    version, count = struct.unpack(">II", file.read(8))
    return list(struct.iter_unpack(">Ii" if signed and version else ">II", file.read(count * 8)))


def mp4_timeline(path):
    """Read sample timestamps without guessing a fixed frame interval."""
    with path.open("rb") as file:
        movie = children(file, (0, path.stat().st_size))[b"moov"]
        for name, start, end in atoms(file, *movie):
            if name != b"trak":
                continue
            track = children(file, (start, end))
            media = children(file, track[b"mdia"])
            file.seek(media[b"hdlr"][0] + 8)
            if file.read(4) != b"vide":
                continue
            if b"edts" in track:
                raise ValueError("This MP4 uses an edit list. Provide --ffprobe to resolve the presentation timeline.")
            time_scale, duration = clock(file, media[b"mdhd"])
            sample_table = children(file, children(file, media[b"minf"])[b"stbl"])
            timestamps = []
            current_pts = 0
            for count, delta in table(file, sample_table[b"stts"]):
                timestamps.extend(range(current_pts, current_pts + count * delta, delta))
                current_pts += count * delta
            if b"ctts" in sample_table:
                offsets = [offset for count, offset in table(file, sample_table[b"ctts"], signed=True) for _ in range(count)]
                if len(offsets) != len(timestamps):
                    raise ValueError("MP4 composition offset and decoding timestamp counts differ")
                timestamps = sorted(pts + offset for pts, offset in zip(timestamps, offsets, strict=True))
            return Fraction(1, time_scale), duration, timestamps
    raise ValueError("No video track found in the MP4")


def timeline(path, ffprobe):
    ffprobe = ffprobe or shutil.which("ffprobe")
    if ffprobe is None:
        return mp4_timeline(path)
    process = subprocess.run(
        [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_frames", "-show_streams",
         "-show_entries", "stream=time_base,duration_ts:frame=best_effort_timestamp", "-of", "json", str(path)],
        check=True, capture_output=True, text=True,
    )
    result = json.loads(process.stdout)
    stream = result["streams"][0]
    time_base = Fraction(stream["time_base"])
    duration = stream.get("duration_ts")
    timestamps = [int(frame["best_effort_timestamp"]) for frame in result["frames"]]
    return time_base, None if duration is None else int(duration), timestamps


def parse_arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--ffprobe", type=Path, help="Explicit ffprobe executable path for the source timeline")
    parser.add_argument("--ffmpeg", type=Path, help="Explicit ffmpeg executable path for frame decoding")
    selector = parser.add_mutually_exclusive_group()
    selector.add_argument("--at", help="Comma-separated seconds from the first presentation frame")
    selector.add_argument("--pts", help="Comma-separated exact source PTS integers")
    selector.add_argument("--every", type=Fraction, help="Interval in seconds from --from through --to")
    parser.add_argument("--from", dest="start", type=Fraction, default=Fraction(0))
    parser.add_argument("--to", dest="end", type=Fraction)
    parser.add_argument("--crop", help="Pixel rectangle x,y,width,height")
    parser.add_argument("--width", type=int, help="Scale extracted frames to this width")
    parser.add_argument("--sheet", action="store_true", help="Also save an annotated contact sheet")
    options = parser.parse_args()
    if bool(options.at or options.pts or options.every is not None) != (options.out is not None):
        parser.error("Frame selection and --out must be specified together")
    if options.sheet and options.out is None:
        parser.error("--sheet requires a frame selection")
    return options


def select_frames(options, timestamps, time_base):
    if options.pts:
        indices = {pts: index for index, pts in enumerate(timestamps)}
        return sorted({indices[int(pts)] for pts in options.pts.split(",")})
    duration = (timestamps[-1] - timestamps[0]) * time_base
    if options.at:
        times = [Fraction(value) for value in options.at.split(",")]
    else:
        end = options.end if options.end is not None else duration
        if options.every <= 0 or end < options.start:
            raise ValueError("Sampling interval and range must be positive and ordered")
        count = (end - options.start) // options.every + 1
        times = [options.start + i * options.every for i in range(count)]
    if any(time < 0 or time > duration for time in times):
        raise ValueError("A requested timestamp lies outside the decoded video frames")
    return sorted({bisect.bisect_left(timestamps, timestamps[0] + time / time_base) for time in times})


def contact_sheet(images, output):
    from PIL import Image, ImageDraw

    columns = min(3, len(images))
    width, height = images[0][0].size
    tile_height = height + 21
    rows = (len(images) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * width, rows * tile_height), (29, 32, 36))
    draw = ImageDraw.Draw(sheet)
    for index, (image, label) in enumerate(images):
        x = index % columns * width
        y = index // columns * tile_height
        sheet.paste(image, (x, y))
        draw.text((x + 4, y + height + 3), label, fill="white")
    sheet.save(output)


def decode_ffmpeg(options, pts, time_base, seconds):
    from PIL import Image

    # Seek slightly earlier so FFmpeg's microsecond seek cannot skip the required source PTS.
    process = subprocess.run(
        [str(options.ffmpeg), "-hide_banner", "-nostdin", "-loglevel", "info", "-copyts",
         "-ss", f"{max(0, seconds - 0.05):.6f}", "-noautorotate", "-i", str(options.input),
         "-map", "0:v:0", "-vf", rf"select=gte(pts\,{pts}),showinfo", "-frames:v", "1",
         "-c:v", "png", "-threads", "1", "-f", "image2pipe", "pipe:1"],
        capture_output=True, check=True,
    )
    log = process.stderr.decode("utf-8", errors="replace")
    decoded_clock = re.search(r"config in time_base:\s*(\d+/\d+)", log)
    decoded_pts = re.search(r"\bn:\s*0\s+pts:\s*(-?\d+)", log)
    if (not decoded_clock or not decoded_pts or Fraction(decoded_clock.group(1)) != time_base
            or int(decoded_pts.group(1)) != pts or not process.stdout):
        raise ValueError(f"FFmpeg seek could not be verified for source PTS {pts}")
    with Image.open(BytesIO(process.stdout)) as image:
        return image.convert("RGB")


def decode(options):
    import cv2

    time_base, duration, timestamps = timeline(options.input, options.ffprobe)
    if not timestamps or any(a >= b for a, b in zip(timestamps, timestamps[1:])):
        raise ValueError("The video track has missing or non-unique frame PTS")
    video = cv2.VideoCapture(str(options.input), cv2.CAP_FFMPEG)
    if not video.isOpened():
        raise ValueError("OpenCV FFmpeg backend could not open the local recording")
    if int(video.get(cv2.CAP_PROP_FRAME_COUNT)) != len(timestamps):
        raise ValueError("Decoder frame count does not agree with the source timeline")
    width, height = (int(video.get(prop)) for prop in (cv2.CAP_PROP_FRAME_WIDTH, cv2.CAP_PROP_FRAME_HEIGHT))
    codec = int(video.get(cv2.CAP_PROP_FOURCC)).to_bytes(4, "little").decode("ascii").rstrip("\0")
    result = {
        "inputPath": str(options.input), "filename": options.input.name, "codec": codec, "width": width, "height": height,
        "frameCount": len(timestamps), "averageFps": video.get(cv2.CAP_PROP_FPS),
        "timeBase": [time_base.numerator, time_base.denominator],
        "firstPts": timestamps[0], "lastPts": timestamps[-1],
        "duration": None if duration is None else float(duration * time_base),
        "variableFrameIntervals": len(set(b - a for a, b in zip(timestamps, timestamps[1:]))) > 1,
    }
    if options.out is None:
        return result
    from PIL import Image, ImageDraw

    crop = None if options.crop is None else tuple(int(value) for value in options.crop.split(","))
    if crop is not None:
        x, y, w, h = crop
        if min(x, y) < 0 or min(w, h) <= 0 or x + w > width or y + h > height:
            raise ValueError("Crop lies outside the source image")
    if options.width is not None and options.width < 1:
        raise ValueError("--width must be positive")
    initial_offset_ms = 0
    if options.ffmpeg is None:
        ok, _ = video.read()
        if not ok:
            raise ValueError("Could not decode the first source frame")
        initial_offset_ms = video.get(cv2.CAP_PROP_POS_MSEC)
    indices = select_frames(options, timestamps, time_base)
    options.out.mkdir(parents=True, exist_ok=True)
    evidence = []
    images = []
    sheet_size = 30
    sheet_count = (len(indices) + sheet_size - 1) // sheet_size
    for index in indices:
        pts = timestamps[index]
        seconds = float((pts - timestamps[0]) * time_base)
        if options.ffmpeg is not None:
            image = decode_ffmpeg(options, pts, time_base, seconds)
            if image.size != (width, height):
                raise ValueError("FFmpeg output dimensions do not agree with the indexed track")
        else:
            video.set(cv2.CAP_PROP_POS_FRAMES, index)
            ok, frame = video.read()
            decoded_ms = video.get(cv2.CAP_PROP_POS_MSEC) - initial_offset_ms
            if not ok or int(video.get(cv2.CAP_PROP_POS_FRAMES)) - 1 != index or abs(decoded_ms - seconds * 1000) > 1000 * float(time_base):
                raise ValueError(f"Decoder seek could not be verified for source PTS {pts}")
            image = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        # The supplied game recordings render the account identifier against the bottom edge.
        ImageDraw.Draw(image).rectangle((0, int(height * 0.96), width - 1, height - 1), fill="black")
        if crop is not None:
            x, y, w, h = crop
            image = image.crop((x, y, x + w, y + h))
        if options.width is not None:
            image = image.resize((options.width, round(image.height * options.width / image.width)), Image.Resampling.LANCZOS)
        filename = f"frame-{index:06d}-pts-{pts}.png"
        image.save(options.out / filename)
        if options.sheet:
            image.thumbnail((640, 360), Image.Resampling.LANCZOS)
            images.append((image, f"{seconds:.5f} s | PTS {pts}"))
        evidence.append({"pts": pts, "index": index, "seconds": seconds, "file": filename})
        if images and (len(images) == sheet_size or len(evidence) == len(indices)):
            sheet_number = (len(evidence) - 1) // sheet_size + 1
            sheet_name = "contact-sheet.png" if sheet_count == 1 else f"contact-sheet-{sheet_number:03d}.png"
            contact_sheet(images, options.out / sheet_name)
            images.clear()
    result["frames"] = evidence
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(decode(parse_arguments()), ensure_ascii=True))
    except (ImportError, KeyError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
