#!/usr/bin/env python3
"""Inventory scheduling declarations and literal links in a pinned HSR data tree."""

import argparse
from collections import Counter, defaultdict
from contextlib import ExitStack, contextmanager
import gzip
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile


COMMIT = 'dde48a7383175f4f12782d145f57c3054d3a5c93'
MASTER_TABLES = tuple(f'ExcelOutput/{name}.json' for name in (
    'AvatarConfig', 'AvatarConfigLD', 'AvatarServantConfig', 'MonsterConfig',
    'BattleEventConfig', 'BattleEventConfigLD', 'BattleEventSkillConfig',
    'BattleEventSkillConfigLD', 'StageBattleEventConfig', 'MonsterSkillConfig',
    'AvatarSkillConfig', 'AvatarSkillConfigLD', 'AvatarServantSkillConfig',
    'AvatarUltraSkillConfig',
))
REQUESTS = set('''TurnInsertAbility TurnInsertAction TurnInsertAssistantAbility
    AutoUseUltraSkill AITryInsertUltra UseSkillOneMore'''.split())
TRACKED = REQUESTS | set('''TurnInsertAbilityCondition TurnInsertAbilityConditionBase
    AbortInsertAbility GlobalModifyInsertAbilityPriority
    ByCheckInsertAction ByCompareNextUnusedInsertAction ByCompareUnusedInsertAbilityCount
    ByCompareUnusedUltraSkillCount ByHaveInsertUltraWait ByHasInsertAbilityPending
    ByHasInsertActionByTarget ByIsFirstInsertAbilityInQueue
    ByHasInsertAbilityExecutingDuringGameModePause ByIsInsertAction
    SetDynamicValueByWaitUltraCount ByCurrentTurnState ByIsTurnOwnerEntity
    ByIsTurnActionEntity ByTurnOwnerActionPhaseEnd ByTurnOwnerHasActionInTurn
    ByTurnOwnerHasPendingOneMore ByIsTopActionDelayTarget
    TriggerAbility IncludeTaskListTemplate IncludeGlobalTaskListTemplate
    TriggerParallelTaskListTemplate TriggerModifierCustomEvent
    PauseToTurnEnd WaitForTurnEnd WaitTurnCount PauseGameModeToState
    ModifyActionDelay ModifyCurrentSkillDelayCost ResetActionDelay SetActionDelay
    SetActionDelayNearTarget SetupActionDelayLink ForceSyncActionDelayLink
    CancelActionDelayLink LockActionDelayChange RedirectActionDelayChange
    SetCurrentTurnActionEntity SetEntityActionState SetMonsterPhase CharacterChangePhase
    CreateBattleEvent CreateBattleEventEntityFromStage CreateBattleEventServant
    CreateServant ChangeBattleEventOwner UnloadBattleEvent ShowBattleEventButton
    CreateBattleEventFromGridFightBackend SetStageBattleEvents
    InsertBattlePerform ByHasInsertBattlePerform DiceCombatTaskConfig_InsertAbility
    RtInsertSkill RtTriggerAbility DamagePerformFinish AbortModifierPhasePerform
    ByInTurnBasedGameModeState ByHasPausedElationTime ByIsInElationTime
    ForceKill SetDieImmediately ByCheckActionDelayEffectType
    ByIsForbidChangeOthersActionDelay LockTargetActionDelay CheckTurnStateAxis
    ByIsEntityActionState ByCompareTurnActionEntityTeamType
    SetDynamicValueByDelayCumulate SetDynamicValueByElationTimeSkillCount
    ForceShowActionDelay HideEntityInActionBarByDelay LevelChallengeTurnAcc
    SetLevelChallengeTurnLimit ByCompareSelectSkillEffect UseSkill'''.split())
PRIORITY_FIELD = re.compile(r'Priority|Priorty|^SortBy$')
INTERFACE_FIELDS = {
    'AbilityName', 'InsertAbilityName', 'PrepareAbilityName', 'ThenAbilityName',
    'EntryAbility', 'PrepareAbility', 'AbilityList', 'ModifierName', 'TaskListTemplateName',
    'TemplateName', 'OnInsertAbort', 'OnStart', 'OnAdd', 'OnFinish',
    'OnDynamicValueChange', 'OnChange', 'OnBattleEventCreate',
}
HOOKS = {
    'OnStart', 'OnAdd', 'OnFinish', 'OnEnd', 'OnSuccess', 'OnInsertAbort',
    'OnChange', 'OnEnter', 'OnExit', 'OnWaveMonster', 'OnEnterBattle', 'OnBattleEventCreate',
}
SPECIAL_FIELDS = {
    'PendingInsertAbilityPriority', 'SkipPendingInsertAbilityPreCheck', 'SkipInsertAction',
    'CanUseInInsertAction', 'HaveActionDelay', 'ActionDelayRatio', 'PauseTurnState',
    'FollowSameTagNormalAction', 'InsertAbilityCustomFlag', 'AbortUnusedInsertAbility',
}
ROOTS = {'ConfigCharacter', 'ConfigEntity', 'ConfigAI', 'ConfigSummonUnit'}
ID_FIELDS = {
    'AvatarID': 'avatar', 'MonsterID': 'monster', 'BattleEventID': 'battle-event',
    'ServantID': 'servant', 'SkillID': 'skill-id', 'EventID': 'battle-event',
}
ENTITY_CREATORS = {
    'CreateBattleEvent', 'CreateBattleEventEntityFromStage', 'CreateServant',
    'CreateBattleEventServant', 'CreateBattleEventFromGridFightBackend', 'UnloadBattleEvent',
}


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args])


def pointer(path):
    return ''.join('/' + str(part).replace('~', '~0').replace('/', '~1') for part in path)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def short_type(node):
    raw = node.get('$type')
    return raw.removeprefix('RPG.GameCore.') if isinstance(raw, str) else ''


@contextmanager
def json_lines(path):
    with path.open('wb') as raw:
        with gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0) as compressed:
            with io.TextIOWrapper(compressed, encoding='utf-8', newline='\n') as stream:
                yield lambda row: stream.write(encode(row) + '\n')


def blobs(repo, commit):
    tree = git(repo, 'ls-tree', '-rz', commit, '--', 'Config', *MASTER_TABLES)
    entries = []
    with tempfile.TemporaryFile() as commands:
        for line in tree.split(b'\0'):
            if not line:
                continue
            meta, path = line.split(b'\t', 1)
            _mode, kind, oid = meta.split()
            if kind != b'blob':
                raise ValueError(f'Expected a regular Git blob: {path!r}')
            entries.append((path.decode(), oid))
            commands.write(oid + b'\n')
        commands.seek(0)
        with subprocess.Popen(['git', '-C', str(repo), 'cat-file', '--batch'],
                              stdin=commands, stdout=subprocess.PIPE) as process:
            for path, oid in entries:
                header = process.stdout.readline().split()
                if len(header) != 3 or header[:2] != [oid, b'blob']:
                    raise ValueError(f'Cannot read {path}: {header!r}')
                size = int(header[2])
                data = process.stdout.read(size)
                if len(data) != size or process.stdout.read(1) != b'\n':
                    raise ValueError(f'Incomplete Git blob: {path}')
                yield path, data
            if process.wait() != 0:
                raise RuntimeError('git cat-file failed')


def symbol(node, path):
    if len(path) >= 2 and isinstance(path[-1], int) and isinstance(node.get('Name'), str):
        if path[-2] in ('AbilityList', 'TaskListTemplate', 'GlobalTemplates', 'TaskListTemplates'):
            return ('ability' if path[-2] == 'AbilityList' else 'template', node['Name'])
        if path[-2] == 'SkillList':
            return 'skill', node['Name']
    if len(path) >= 2 and path[-2] in ('GlobalModifiers', 'Modifiers', 'ModifierMap'):
        return 'modifier', path[-1]
    return None


def literal_kind(key):
    if key in ('AbilityName', 'InsertAbilityName', 'PrepareAbilityName', 'ThenAbilityName',
               'EntryAbility', 'PrepareAbility', 'AbilityList', 'AbilityNames', 'BindUltraSkillNames'):
        return 'ability'
    if key in ('ModifierName', 'ModifierNames', 'ModifierNameList'):
        return 'modifier'
    if key in ('TaskListTemplateName', 'TemplateName'):
        return 'template'
    return None


def walk(node, path=(), ancestors=()):
    if isinstance(node, dict):
        yield node, path, ancestors
        parents = (*ancestors, (node, path))
        for key, value in node.items():
            if isinstance(value, (dict, list)):
                yield from walk(value, (*path, key), parents)
    elif isinstance(node, list):
        for i, value in enumerate(node):
            if isinstance(value, (dict, list)):
                yield from walk(value, (*path, i), ancestors)


def at(file, path):
    return f'{file}#{pointer(path)}'


def context(path, ancestors):
    scopes = []
    guards = []
    for parent, location in ancestors:
        if info := symbol(parent, location):
            scopes.append({'kind': info[0], 'name': info[1], 'pointer': pointer(location)})
        field = path[len(location)]
        if 'CallbackConfig' in parent or (location and '_CallbackList' in location[-2:-1]):
            scopes.append({'kind': 'callback', 'event': parent.get('Event'),
                           'priority': parent.get('Priority'), 'priorityPresent': 'Priority' in parent,
                           'pointer': pointer(location)})
        elif field in HOOKS or (isinstance(field, str) and field.startswith('On') and
                                isinstance(parent.get(field), (dict, list))):
            scopes.append({'kind': 'hook', 'name': field, 'pointer': pointer((*location, field))})
        if field in ('SuccessTaskList', 'FailedTaskList', 'TrueTaskList', 'FalseTaskList'):
            guards.append({'branch': field, 'ownerType': short_type(parent),
                           'pointer': pointer((*location, 'Predicate' if 'Predicate' in parent else field)),
                           'predicatePresent': 'Predicate' in parent})
        elif field == 'TaskList' and ('Predicate' in parent or 'TargetType' in parent):
            guards.append({'branch': field, 'ownerType': short_type(parent),
                           'pointer': pointer((*location, 'Predicate' if 'Predicate' in parent else 'TargetType')),
                           'predicatePresent': 'Predicate' in parent})
        elif field in ('CaseTaskList', 'EventList', 'Ranges'):
            guards.append({'branch': field, 'ownerType': short_type(parent),
                           'pointer': pointer((*location, field, path[len(location) + 1])),
                           'predicatePresent': False})
    return scopes, guards


def references(node, path, file):
    owner_type = short_type(node)
    for key, value in node.items():
        kind = literal_kind(key)
        if key == 'Name' and owner_type in ('IncludeGlobalTaskListTemplate',
                                             'IncludeTaskListTemplate', 'TriggerParallelTaskListTemplate'):
            kind = 'template'
        if kind is None and key in ID_FIELDS and owner_type in ENTITY_CREATORS:
            literal = value.get('FixedValue', {}).get('Value') if isinstance(value, dict) else value
            if type(literal) is int:
                location = (*path, key, 'FixedValue', 'Value') if isinstance(value, dict) else (*path, key)
                yield ID_FIELDS[key], literal, at(file, location), key
        if kind is None:
            if isinstance(value, str) and value.startswith('Config/') and value.endswith('.json'):
                yield 'file', value, at(file, (*path, key)), key
            continue
        if isinstance(value, str):
            yield kind, value, at(file, (*path, key)), key
        elif isinstance(value, dict) and isinstance(value.get('Value'), str):
            yield kind, value['Value'], at(file, (*path, key, 'Value')), key
        elif isinstance(value, list):
            for index, item in enumerate(value):
                if isinstance(item, str):
                    yield kind, item, at(file, (*path, key, index)), key
                elif isinstance(item, dict) and isinstance(item.get('Value'), str):
                    yield kind, item['Value'], at(file, (*path, key, index, 'Value')), key


class Inventory:
    def __init__(self, outputs):
        self.outputs = outputs
        self.coverage = defaultdict(Counter)
        self.types = Counter()
        self.watched = Counter()
        self.type_fields = defaultdict(Counter)
        self.field_values = defaultdict(Counter)
        self.priority_fields = defaultdict(Counter)
        self.callback_priorities = defaultdict(Counter)
        self.skill_fields = defaultdict(Counter)
        self.declarations = {}
        self.custom_switches = {}
        self.issues = []
        self.files = set()
        self.symbols = defaultdict(list)
        self.refs = []
        self.request_refs = set()

    def read(self, file, data):
        parts = file.split('/')
        family = '/'.join(parts[:2]) if len(parts) > 2 else parts[0]
        coverage = self.coverage[family]
        coverage['blobs'] += 1
        coverage['bytes'] += len(data)
        self.files.add(file)
        try:
            root = json.loads(data)
        except (UnicodeError, ValueError, RecursionError) as error:
            self.issues.append({'file': file, 'error': str(error)})
            return
        coverage['parsed'] += 1
        if file == 'Config/GlobalConfig/PriorityConfig.json':
            self.declarations = root
        if file == 'Config/GlobalConfig/GameCoreConstValue.json':
            self.custom_switches = root.get('CustomSwitchMap', {})
        self.scan(file, root, count=file.startswith('Config/'), family=family)

    def scan(self, file, root, *, count, family):
        for node, path, ancestors in walk(root):
            node_type = short_type(node)
            if node_type and count:
                self.types[node.get('$type')] += 1
            if name := symbol(node, path):
                self.symbols[name].append(at(file, path))
                self.outputs['symbols']({'kind': name[0], 'name': name[1], 'site': at(file, path),
                                         **({'skill': node} if name[0] == 'skill' else {})})
                if name[0] == 'skill' and file.startswith('Config/ConfigCharacter/'):
                    skill_type = encode(node.get('SkillType')) if 'SkillType' in node else 'omitted'
                    self.skill_fields[skill_type].update(['entries', *(k for k in node if PRIORITY_FIELD.search(k))])
            if not count and len(path) == 1:
                for id_field, kind in ID_FIELDS.items():
                    if type(node.get(id_field)) is int:
                        identifier = node[id_field]
                        self.symbols[(kind, identifier)].append(at(file, path))
                        self.outputs['symbols']({'kind': kind, 'name': identifier, 'site': at(file, path),
                                                 'idField': id_field})
            ref_rows = list(references(node, path, file)) if node.keys() & INTERFACE_FIELDS or (
                not count or family.split('/')[-1] in ROOTS or
                any(key in node for key in ('ModifierNames', 'ModifierNameList', 'AbilityNames', 'BindUltraSkillNames')) or
                node_type in ENTITY_CREATORS or node_type in (
                    'IncludeGlobalTaskListTemplate', 'IncludeTaskListTemplate', 'TriggerParallelTaskListTemplate',
                )
            ) else []
            if ref_rows:
                scopes, _ = context(path, ancestors)
                self.refs.extend((kind, value, site, field, file, scopes, node_type)
                                 for kind, value, site, field in ref_rows)
                if node_type in REQUESTS or node_type in ('TriggerAbility', 'AbortInsertAbility', 'AbortUnusedInsertAbility'):
                    self.request_refs.update(site for _, _, site, _ in ref_rows)
            if not count:
                continue
            callback = 'CallbackConfig' in node or (len(path) >= 2 and path[-2] == '_CallbackList')
            if callback:
                event = node.get('Event')
                priority = 'omitted' if 'Priority' not in node else encode(node['Priority'])
                self.callback_priorities[encode(event)][priority] += 1
                self.outputs['callbacks']({'site': at(file, path), 'event': event,
                                           'priority': node.get('Priority'), 'priorityPresent': 'Priority' in node,
                                           'scope': context(path, ancestors)[0]})
            selected_fields = [key for key in node if key in SPECIAL_FIELDS or PRIORITY_FIELD.search(key)]
            if family == 'Config/GlobalConfig' and file.endswith('/PriorityConfig.json'):
                selected_fields = []
            for key in selected_fields:
                if not callback or key != 'Priority':
                    schema = node_type or ('$callback' if callback else '$untyped')
                    self.priority_fields[(schema, key)][encode(node[key])] += 1
                self.outputs['fields']({'site': at(file, (*path, key)), 'field': key,
                                        'type': node.get('$type'), 'value': node[key]})
            if node_type not in TRACKED or node.get('$type') != f'RPG.GameCore.{node_type}':
                continue
            self.watched[node_type] += 1
            self.type_fields[node_type].update(node.keys() - {'$type'})
            for key, value in node.items():
                if key != '$type' and (not isinstance(value, (dict, list)) or key in (
                    'AbortBehaviorFlags', 'PreCheck', 'PriorityKeyMapping', 'CustomTags',
                )):
                    self.field_values[(node_type, key)][encode(value)] += 1
            scopes, guards = context(path, ancestors)
            self.outputs['sites']({'site': at(file, path), 'type': node_type,
                                   'family': family, 'source': Path(file).stem,
                                   'scope': scopes, 'guards': guards, 'node': node})

    def resolve_references(self):
        totals = defaultdict(Counter)
        for kind, value, site, field, file, scopes, operation in self.refs:
            if kind == 'file':
                choices = [value] if value in self.files else []
            else:
                choices = self.symbols.get((kind, value), [])
            same_file = [choice for choice in choices if choice.startswith(f'{file}#')]
            status = 'unresolved' if not choices else 'unique' if len(choices) == 1 else 'multiple'
            totals[kind][status] += 1
            if site in self.request_refs:
                totals[kind + ':request-or-trigger'][status] += 1
            self.outputs['references']({'site': site, 'kind': kind, 'value': value,
                                        'field': field, 'scope': scopes, 'operation': operation, 'status': status,
                                        'candidates': choices, 'sameFile': same_file})
        return totals

    def summary(self, commit):
        ref_totals = self.resolve_references()
        field_values = defaultdict(dict)
        for (node_type, field), values in sorted(self.field_values.items()):
            field_values[node_type][field] = values
        typed_fields = {}
        for node_type, count in self.watched.items():
            fields = self.type_fields[node_type]
            applicable = set(fields)
            if node_type == 'TurnInsertAbility':
                applicable.add('InsertAbilityPriority')
            if node_type == 'TurnInsertAction':
                applicable.add('InsertActionPriority')
            typed_fields[node_type] = {
                field: {'present': fields[field], 'omitted': count - fields[field]}
                for field in sorted(applicable)
            }
        return {
            'commit': commit, 'coverage': self.coverage, 'parseIssues': self.issues,
            'allTypes': self.types, 'trackedCounts': self.watched, 'typedFields': typed_fields,
            'typedValues': field_values, 'callbackPriorityByEvent': self.callback_priorities,
            'characterSkillEntryFieldCountsBySkillType': self.skill_fields,
            'priorityAndInterfaceValuesByOwner': {f'{t}/{k}': v for (t, k), v in self.priority_fields.items()},
            'priorityDeclarations': self.declarations, 'customSwitchMap': self.custom_switches,
            'literalLinkCounts': ref_totals,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', required=True, type=Path, help='Local TurnBasedGameData repository')
    parser.add_argument('--commit', default=COMMIT, help='Data revision, defaults to the audited v4.8 commit')
    parser.add_argument('--out', required=True, type=Path, help='Destination for the generated indexes')
    args = parser.parse_args()
    commit = git(args.repo, 'rev-parse', '--verify', args.commit + '^{commit}').decode().strip()
    args.out.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        outputs = {name: stack.enter_context(json_lines(args.out / f'{name}.jsonl.gz'))
                   for name in ('sites', 'callbacks', 'fields', 'symbols', 'references')}
        inventory = Inventory(outputs)
        for file, data in blobs(args.repo, commit):
            inventory.read(file, data)
        summary = inventory.summary(commit)
    (args.out / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2,
                                                      sort_keys=True, allow_nan=False) + '\n', encoding='utf-8')
    if summary['parseIssues']:
        parser.exit(1, f"Scan found {len(summary['parseIssues'])} unreadable JSON files. See summary.json.\n")


if __name__ == '__main__':
    main()
