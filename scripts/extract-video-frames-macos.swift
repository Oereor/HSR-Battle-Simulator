// Optional local macOS decoder. The existing Python extractor remains portable.
// swift scripts/extract-video-frames-macos.swift INPUT OUTPUT_DIRECTORY PTS...
// PTS integers use the source clock, 1/90000 second for MoC-SW999.mp4.
import AVFoundation
import AppKit
import Foundation

let args = CommandLine.arguments
guard args.count >= 4 else {
    fputs("Usage: swift extract-video-frames-macos.swift INPUT OUTPUT_DIRECTORY PTS...\n", stderr)
    exit(2)
}
let output = URL(fileURLWithPath: args[2], isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
let generator = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: args[1])))
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero
generator.appliesPreferredTrackTransform = true
for value in args.dropFirst(3) {
    guard let pts = Int64(value) else { fatalError("Invalid PTS \(value)") }
    let requested = CMTime(value: pts, timescale: 90000)
    let result = try await generator.image(at: requested)
    let image = result.image
    let actual = result.actualTime
    guard CMTimeCompare(actual, requested) == 0 else { fatalError("PTS mismatch \(pts), actual \(actual)") }
    let bitmap = NSBitmapImageRep(cgImage: image)
    try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent("\(pts).png"))
    print("\(pts) \(image.width)x\(image.height) actual=\(actual.value)/\(actual.timescale)")
}
