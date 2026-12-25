"""V5/V6 draft storage validation. Flow semantics belong to the explicit compiler."""
import math
import tomllib
import re


def _number(value):
    return type(value) in (int, float) and math.isfinite(value)


def _valid_dialogue_portrait(portrait):
    if not isinstance(portrait, dict) or not isinstance(portrait.get('src'), str) or not portrait['src'].strip():
        return False
    if 'side' in portrait and portrait['side'] not in ('left', 'right'):
        return False
    if 'crop' not in portrait:
        return True
    crop = portrait['crop']
    return isinstance(crop, dict) and all(
        type(crop.get(key)) in (int, float) and minimum <= crop[key] <= 2**53 - 1 and int(crop[key]) == crop[key]
        for key, minimum in (('x', 0), ('y', 0), ('width', 1), ('height', 1))
    )


def _valid_dialogue_presentation(value):
    if not isinstance(value, dict):
        return False
    if value.get('kind') in ('bottom', 'top', 'centered'):
        return 'anchor' not in value
    anchor = value.get('anchor')
    if value.get('kind') != 'actor-bubble' or not isinstance(anchor, dict):
        return False
    if anchor.get('kind') == 'entity':
        entity_id = anchor.get('entityId')
        return isinstance(entity_id, str) and len(entity_id) <= 256
    return anchor.get('kind') in ('interaction-target', 'player') and 'entityId' not in anchor


def _valid_dialogue_visuals(value):
    def only(item, *keys):
        return isinstance(item, dict) and item.keys() <= set(keys)

    def src(item):
        return isinstance(item, str) and bool(item.strip())

    def vector(v, length=2):
        return isinstance(v, list) and len(v) == length and all(_number(x) for x in v)

    def point_name(v):
        return src(v) and v != '__proto__'

    def points(v):
        return isinstance(v, dict) and all(point_name(k) and (p is None or vector(p)) for k,p in v.items())

    def layout(data):
        if not only(data, 'reference', 'anchor', 'pivot', 'offset', 'rect', 'size', 'constraints', 'points', 'anchorPoint', 'pivotPoint', 'order'):
            return False
        if not points(data.get('points', {})) or any(data.get(k) is not None and not point_name(data[k]) for k in ('anchorPoint','pivotPoint')):
            return False
        if data.get('order') is not None and not _number(data['order']):
            return False
        if data.get('reference', 'stage') not in ('viewport','stage','safeArea','custom','dialogueArea'):
            return False
        if any(k in data and not vector(data[k]) for k in ('anchor','pivot','offset')):
            return False
        if 'rect' in data and not (vector(data['rect'],4) and min(data['rect'][2:]) > 0):
            return False
        size = data.get('size', {})
        if not only(size,'mode','value','height') or size.get('mode','native') not in ('referenceHeight','referenceWidth','viewportHeight','viewportWidth','native','designPixels'):
            return False
        if any(k in size and not (_number(size[k]) and size[k] > 0) for k in ('value','height')):
            return False
        c = data.get('constraints')
        if c is None:
            return True
        limits = ('minHeight','maxHeight','minWidth','maxWidth')
        return (only(c,*limits,'keepPivotVisible','pivotSafeMargin')
                and all(c.get(k) is None or _number(c[k]) and c[k]>0 for k in limits)
                and isinstance(c.get('keepPivotVisible',False),bool)
                and _number(c.get('pivotSafeMargin',0)) and 0 <= c.get('pivotSafeMargin',0) < .5)

    def stage(data):
        if data is None:
            return True
        if not only(data,'referenceSize','fit','anchor','safeInsets','breakpoints','points','autoLayout') or not points(data.get('points', {})):
            return False
        auto = data.get('autoLayout')
        if auto is not None and not (
            only(auto,'mode','reference','columns','gap','rect')
            and ('rect' not in auto or vector(auto['rect'],4) and min(auto['rect'][2:])>0)
            and auto.get('mode','auto') in ('auto','row','column','grid')
            and auto.get('reference','safeArea') in ('stage','safeArea','viewport','dialogueArea')
            and _number(auto.get('gap',0)) and auto.get('gap',0)>=0
            and _number(auto.get('columns',2)) and 1<=auto.get('columns',2)<=9007199254740991
            and int(auto.get('columns',2))==auto.get('columns',2)):
            return False
        dims = data.get('referenceSize',{'width':1920,'height':1080})
        edges = data.get('safeInsets',[0]*4)
        breaks = data.get('breakpoints',[1,1.5,2])
        return (only(dims,'width','height') and all(_number(dims.get(k)) and dims[k]>0 for k in ('width','height'))
                and data.get('fit','contain') in ('contain','cover','width','height')
                and vector(data.get('anchor',[.5,.5])) and vector(edges,4) and min(edges)>=0
                and edges[0]+edges[2]<1 and edges[1]+edges[3]<1
                and vector(breaks,3) and 0 < breaks[0] < breaks[1] < breaks[2])

    def character(patch):
        if patch is None:
            return True
        if not only(patch, 'src', 'crop', 'position', 'scale', 'zIndex', 'opacity','layout','variants'):
            return False
        if 'layout' in patch and not layout(patch['layout']):
            return False
        variants = patch.get('variants')
        if variants is not None and (not only(variants,'portrait','narrow','standard','ultrawide') or
                                     not all(v is None or layout(v) for v in variants.values())):
            return False
        position, crop, scale, z_index = (patch.get(key) for key in ('position', 'crop', 'scale', 'zIndex'))
        return (
            ('src' not in patch or src(patch['src']))
            and ('position' not in patch or only(position, 'x', 'y') and _number(position.get('x')) and _number(position.get('y')))
            and (crop is None or _valid_dialogue_portrait({'src': 'crop', 'crop': crop}))
            and ('scale' not in patch or _number(scale) and scale > 0)
            and ('opacity' not in patch or _number(patch['opacity']) and 0 <= patch['opacity'] <= 1)
            and ('zIndex' not in patch or _number(z_index) and abs(z_index) <= 2**53 - 1 and int(z_index) == z_index)
        )

    if not only(value, 'characters', 'illustration', 'transition','stage') or not stage(value.get('stage')):
        return False
    cast, illustration, transition = (value.get(key) for key in ('characters', 'illustration', 'transition'))
    return (
        (cast is None or isinstance(cast, dict) and all(key.strip() and character(patch) for key, patch in cast.items()))
        and (illustration is None or only(illustration, 'src', 'fit', 'position', 'scale', 'opacity') and src(illustration.get('src'))
             and character({k: v for k,v in illustration.items() if k != 'fit'})
             and ('fit' not in illustration or illustration['fit'] in ('cover', 'contain')))
        and ('transition' not in value or only(transition, 'kind', 'durationMs') and transition.get('kind') in ('fade', 'move')
             and _number(transition.get('durationMs')) and 0 <= transition['durationMs'] <= 10000)
    )


def validate_value(value):
    if not isinstance(value, dict):
        return ['value must be an object']
    if value.get('type') == 'expression':
        return [] if isinstance(value.get('source'), str) else ['expression source must be a string']
    if value.get('type') == 'literal':
        item = value.get('value')
        return [] if 'value' in value and (item is None or type(item) in (str, bool) or _number(item)) else ['literal must be a finite scalar']
    if value.get('type') == 'memory':
        return [] if isinstance(value.get('key'), str) and isinstance(value.get('path'), list) and all(isinstance(item, str) for item in value['path']) else ['memory reference shape is invalid']
    return ['unsupported value type']


def validate_condition(value, depth=0):
    if depth > 32 or not isinstance(value, dict):
        return ['condition shape or depth is invalid']
    kind = value.get('type')
    if kind in ('all', 'any') and isinstance(value.get('conditions'), list):
        if depth or any(not isinstance(child, dict) or child.get('type') != 'compare' for child in value['conditions']):
            return ['conditions must be flat comparisons']
        return [error for child in value['conditions'] for error in validate_condition(child, depth + 1)]
    if kind == 'compare' and value.get('operator') in ('eq', 'ne', 'gt', 'gte', 'lt', 'lte'):
        return validate_value(value.get('left')) + validate_value(value.get('right'))
    return ['unsupported condition shape']


def validate_event(value):
    if not isinstance(value, dict) or value.get('type') != 'event' or not isinstance(value.get('eventType'), str) or not _number(value.get('version')):
        return ['event shape is invalid']
    payload = value.get('payload', {})
    if not isinstance(payload, dict):
        return ['payload must be an object']
    if 'correlationId' in value and not isinstance(value['correlationId'], str):
        return ['event correlationId must be a string']
    return [error for item in payload.values() for error in validate_value(item)]

def validate_wait(value):
    if not isinstance(value, dict) or not isinstance(value.get('filters'), list):
        return ['wait filters must be an array']
    errors = []
    for item in value['filters']:
        if not isinstance(item, dict) or not isinstance(item.get('field'), str) or item.get('operator') not in ('eq', 'ne', 'gt', 'gte', 'lt', 'lte'):
            errors.append('event filter shape is invalid')
        else:
            errors.extend(validate_value(item.get('value')))
    if any(field in value and not isinstance(value[field], str) for field in ('sourceModuleId', 'correlationId')):
        errors.append('wait source and correlation ID must be strings')
    if 'timeoutMs' in value and (type(value['timeoutMs']) is not int or not 0 <= value['timeoutMs'] <= 2147483647):
        errors.append('wait timeoutMs is invalid')
    if 'allowMovement' in value and type(value['allowMovement']) is not bool:
        errors.append('wait allowMovement must be boolean')
    return errors

def validate_action(value):
    if isinstance(value, dict) and value.get('type') == 'toml-input-add':
        def valid_name(name):
            return 1 <= len(name) <= 64 and all(ch.isalnum() or ch in '_-' for ch in name)
        name, path, amount = value.get('input'), value.get('path'), value.get('amount')
        if (isinstance(name, str) and (not name or valid_name(name)) and isinstance(path, str)
            and (not path or all(valid_name(part) for part in path.split('.')))
            and type(amount) in (int, float) and -(2**53 - 1) <= amount <= 2**53 - 1 and int(amount) == amount):
            return []
        return ['TOML input action shape is invalid']
    if isinstance(value, dict) and value.get('type') in ('actor-teleport', 'actor-move-step'):
        def draft_id(key):
            item = value.get(key)
            return key not in value or item == '' or isinstance(item, str) and len(item) <= 256 and bool(item.strip())
        directions = ('north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west')
        valid_target = draft_id('tileId') if value['type'] == 'actor-teleport' else 'direction' not in value or value['direction'] in directions
        return [] if draft_id('targetEntityId') and valid_target else ['map actor action shape is invalid']
    if not isinstance(value, dict) or value.get('type') not in ('message', 'visual-state', 'shared-variable', 'shared-variable-input', 'service'):
        return ['map action shape is invalid']
    kind = value['type']
    strings = {'message': ('text',), 'visual-state': ('targetEntityId', 'stateId', 'groupId', 'feedback'),
               'shared-variable': ('variableId',), 'shared-variable-input': ('input',), 'service': ('commandId', 'successMessage')}
    errors = []
    if any(key in value and (not isinstance(value[key], str) or len(value[key]) > 256) for key in strings[kind]):
        errors.append('map action text fields are invalid')
    if kind == 'service' and 'parameters' in value and not isinstance(value['parameters'], dict):
        errors.append('map service parameters must be an object')
    command_id = value.get('commandId')
    if kind == 'service' and isinstance(command_id, str) and command_id and (
        len(command_id) > 128 or not re.fullmatch(r'[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+', command_id)
    ):
        errors.append('map service operation ID is invalid')
    if kind == 'visual-state' and value.get('operation', 'set') not in ('set', 'next', 'previous', 'random', 'shuffle'):
        errors.append('map visual state operation is invalid')
    if kind == 'message' and 'durationSeconds' in value and (not _number(value['durationSeconds']) or not 0.5 <= value['durationSeconds'] <= 15):
        errors.append('map message duration is invalid')
    if kind in ('shared-variable', 'shared-variable-input'):
        name = value.get('input')
        if kind == 'shared-variable-input' and (not isinstance(name, str) or len(name) > 64 or any(not (ch.isalnum() or ch in '_-') for ch in name)):
            errors.append('map action input name is invalid')
        if 'minimum' in value and (value.get('variableOperation') != 'add' or type(value['minimum']) is not int or abs(value['minimum']) > 9007199254740991):
            errors.append('map variable minimum is invalid')
        variable_id = value.get('variableId')
        if isinstance(variable_id, str) and variable_id and not re.fullmatch(r'[a-z][a-z0-9_-]{0,63}', variable_id):
            errors.append('map variable ID is invalid')
        if value.get('variableOperation', 'set') not in ('set', 'add', 'toggle', 'reset'):
            errors.append('map variable operation is invalid')
        if 'value' in value:
            item = value['value']
            integer = _number(item) and abs(item) <= 9007199254740991 and item == int(item)
            if not integer and (value.get('variableOperation') == 'add' or type(item) is not bool and not (isinstance(item, str) and len(item) <= 256)):
                errors.append('map variable value is invalid')
    return errors


def _is_data_pointer(value):
    return isinstance(value, str) and re.fullmatch(r'(?:/(?:[^~/]|~[01])*)*', value) is not None


def _is_data_field_display(display):
    if not isinstance(display, dict) or display.get('mode') not in ('all', 'selected') or not isinstance(display.get('fields'), list):
        return False
    if 'layout' in display and display['layout'] not in ('fixed', 'compact', 'columns'):
        return False
    paths = set()
    for field in display['fields']:
        if not isinstance(field, dict) or not _is_data_pointer(field.get('path')) or field['path'] in paths or (
            'label' in field and not isinstance(field['label'], str)
        ):
            return False
        if field.get('format') in ('ratio', 'range'):
            if 'maxPath' in field and not _is_data_pointer(field['maxPath']):
                return False
            if field['format'] == 'range' and 'minPath' in field and not _is_data_pointer(field['minPath']):
                return False
        elif field.get('format') == 'list':
            items = field.get('itemPaths')
            if not isinstance(items, list) or not all(_is_data_pointer(path) for path in items) or len(set(items)) != len(items):
                return False
        elif field.get('format') != 'value':
            return False
        paths.add(field['path'])
    return True


def _validate_input_toml(source):
    try:
        data = tomllib.loads(source)
    except ValueError as exc:
        return [f'textVariables TOML: {exc}']
    inputs = data.get('inputs', {})
    if set(data) - {'inputs'} or not isinstance(inputs, dict):
        return ['textVariables requires an inputs table']
    errors = []
    for name, spec in inputs.items():
        if not re.fullmatch(r'[\w-]{1,64}', name):
            errors.append(f'{name}: invalid text variable name')
        if isinstance(spec, dict) and 'key' in spec:
            path = spec.get('path', [])
            if isinstance(path, str):
                path = path.split('.') if path else []
            if (set(spec) - {'key', 'path'} or not isinstance(spec['key'], str) or not spec['key'].strip()
                    or not isinstance(path, list) or not all(isinstance(part, str) and part.strip() for part in path)):
                errors.append(f'{name}: invalid memory binding')
            continue
        if not isinstance(spec, dict):
            spec = {'type': {int: 'integer', float: 'number', bool: 'boolean', str: 'string'}.get(type(spec)), 'default': spec}
        kind, ref = spec.get('format', spec.get('type')), spec.get('ref', False)
        if (set(spec) - {'type', 'ref', 'default', 'random', 'format'} or type(ref) is not bool
                or 'random' in spec and (not isinstance(spec['random'], str) or not spec['random'].strip())
                or 'format' in spec and (kind not in ('json', 'toml') or spec.get('type', kind) not in (kind, 'string'))
                or kind not in ('integer', 'number', 'boolean', 'string', 'json', 'toml')
                or ref and (kind in ('toml', 'json', 'number') or 'default' in spec or 'random' in spec)):
            errors.append(f'{name}: invalid input definition')
        elif 'default' in spec:
            value = spec['default']
            valid = (type(value) is int and abs(value) <= 2**53 - 1 if kind == 'integer'
                     else _number(value) if kind == 'number' else type(value) is bool if kind == 'boolean'
                     else isinstance(value, str) and len(value) <= (256 if kind == 'string' else 32768))
            if not valid:
                errors.append(f'{name}: invalid default')
    return errors


def validate_document(preset_key, preset):
    if not isinstance(preset, dict) or preset.get('schemaVersion') not in (5, 6) or preset.get('presetKey') != preset_key:
        return [f'{preset_key}: V5 or V6 identity is required']
    legacy = preset['schemaVersion'] == 5
    kinds = ('condition', 'choice', 'event') if legacy else ('condition', 'choice', 'event', 'action', 'data', 'calculate')
    branches = ('next', 'true', 'false', 'choice') if legacy else ('next', 'true', 'false', 'choice', 'timeout')
    errors = []
    if not isinstance(preset.get('name'), str) or not preset['name'].strip():
        errors.append('name is required')
    bindings = preset.get('textVariables', {})
    if isinstance(bindings, str):
        errors.extend(_validate_input_toml(bindings))
    elif not isinstance(bindings, dict):
        errors.append('textVariables must be TOML text or a legacy binding object')
    else:
        for name, binding in bindings.items():
            if not isinstance(name, str) or not 1 <= len(name) <= 64 or any(not (ch.isalnum() or ch in '_-') for ch in name):
                errors.append(f'{name}: invalid text variable name')
            if isinstance(binding, dict) and binding.get('source') == 'input':
                item = binding.get('defaultValue')
                kind, value_type = binding.get('kind'), binding.get('valueType')
                type_matches = (type(item) is int and abs(item) <= 9007199254740991 if value_type == 'integer'
                                else isinstance(item, str) and len(item) <= 256 if value_type == 'string' else type(item) is bool)
                if kind not in ('value', 'shared-variable') or value_type not in ('integer', 'boolean', 'string') or (
                    'defaultValue' in binding and (kind != 'value' or not type_matches)
                ):
                    errors.append(f'{name}: invalid dialogue input binding')
            elif not isinstance(binding, dict) or not isinstance(binding.get('key'), str) or not isinstance(binding.get('path'), list) or not all(isinstance(part, str) for part in binding['path']):
                errors.append(f'{name}: invalid text variable binding')
    graph = preset.get('graph')
    if not isinstance(graph, dict) or not isinstance(graph.get('nodes'), dict) or not isinstance(graph.get('edges'), dict):
        return errors + ['graph.nodes and graph.edges must be objects']
    for node_id, node in graph['nodes'].items():
        if not isinstance(node, dict) or node.get('id') != node_id or not node_id.strip() or node.get('kind') not in kinds or not isinstance(node.get('title'), str):
            errors.append(f'{node_id}: node identity is invalid')
            continue
        if node['kind'] == 'calculate' and not isinstance(node.get('script'), str):
            errors.append(f'{node_id}: calculation script must be text')
        position, display = node.get('position'), node.get('display')
        if not isinstance(position, dict) or not all(_number(position.get(axis)) for axis in ('x', 'y')):
            errors.append(f'{node_id}: position is invalid')
        if not isinstance(display, dict) or display.get('shape') not in ('rectangle', 'rounded', 'diamond', 'hexagon', 'pill', 'document') or not isinstance(display.get('colorToken'), str):
            errors.append(f'{node_id}: display is invalid')
        elif type(display.get('widthUnits')) is not int or type(display.get('heightUnits')) is not int or not 4 <= display['widthUnits'] <= 40 or not 3 <= display['heightUnits'] <= 40:
            errors.append(f'{node_id}: display size is invalid')
        if isinstance(display, dict) and 'whitespace' in display:
            whitespace = display['whitespace']
            if not isinstance(whitespace, dict) or any(key not in ('header', 'content', 'outputs', 'top', 'sections', 'bottom', 'height') or type(value) is not bool for key, value in whitespace.items()):
                errors.append(f'{node_id}: whitespace settings are invalid')
        if node['kind'] == 'data':
            if not isinstance(node.get('text'), str) or any(field in node for field in ('lines', 'lineOrder', 'inputs', 'inputOrder', 'outputs', 'outputOrder')):
                errors.append(f'{node_id}: data nodes require text and cannot have dialogue lines or ports')
            if 'renderMode' in node and node['renderMode'] not in ('text', 'json', 'toml'):
                errors.append(f'{node_id}: data render mode is invalid')
            if 'fieldDisplay' in node and not _is_data_field_display(node['fieldDisplay']):
                errors.append(f'{node_id}: data field display is invalid')
            if 'displayTemplate' in node and not isinstance(node['displayTemplate'], str):
                errors.append(f'{node_id}: data display template is invalid')
            if isinstance(display, dict) and 'dataLayout' in display and display['dataLayout'] not in ('fixed', 'compact', 'columns'):
                errors.append(f'{node_id}: data layout is invalid')
            continue
        for name, order_name in (('lines', 'lineOrder'), ('inputs', 'inputOrder'), ('outputs', 'outputOrder')):
            items, order = node.get(name), node.get(order_name)
            if not isinstance(items, dict) or not isinstance(order, list) or not all(isinstance(item, str) for item in order):
                errors.append(f'{node_id}: {name} collection is invalid')
                continue
            if len(set(order)) != len(order) or set(order) != set(items):
                errors.append(f'{node_id}: {name} order is invalid')
            for item_id, item in items.items():
                if not isinstance(item, dict) or item.get('id') != item_id:
                    errors.append(f'{node_id}: {name} id is invalid')
                    continue
                if name == 'lines' and (not isinstance(item.get('label', item.get('speaker')), str) or not isinstance(item.get('text'), str)):
                    errors.append(f'{node_id}: line shape is invalid')
                if name == 'lines' and 'presentation' in item and not _valid_dialogue_presentation(item['presentation']):
                    errors.append(f'{node_id}: dialogue presentation shape is invalid')
                if name == 'lines' and 'portrait' in item and not _valid_dialogue_portrait(item['portrait']):
                    errors.append(f'{node_id}: dialogue portrait shape is invalid')
                if name == 'lines' and 'visuals' in item and not _valid_dialogue_visuals(item['visuals']):
                    errors.append(f'{node_id}: dialogue visuals shape is invalid')
                if name == 'outputs' and item.get('branch') not in branches:
                    errors.append(f'{node_id}: branch shape is invalid')
                if name != 'lines' and 'label' in item and not isinstance(item['label'], str):
                    errors.append(f'{node_id}: port label is invalid')
        if not isinstance(node.get('inputs'), dict) or len(node['inputs']) != 1 or not isinstance(node.get('inputOrder'), list) or len(node['inputOrder']) != 1:
            errors.append(f'{node_id}: node requires exactly one input')
        if node['kind'] == 'condition':
            if 'formula' in node and (not isinstance(node['formula'], str) or 'condition' in node):
                errors.append(f'{node_id}: condition formula must be a string and the only condition format')
            if 'condition' in node:
                errors.extend(validate_condition(node['condition']))
        if node['kind'] == 'condition':
            outputs = node.get('outputs', {})
            def fixed_output(branch, label):
                item = outputs.get(f'port:{node_id}:output:{branch}')
                return isinstance(item, dict) and item.get('branch') == branch and item.get('label') == label
            if not isinstance(outputs, dict) or len(outputs) != 2 or any(
                not fixed_output(branch, label)
                for branch, label in (('true', '成立'), ('false', '不成立'))
            ):
                errors.append(f'{node_id}: condition requires fixed true/false outputs')
        if node['kind'] == 'event':
            if node.get('mode') not in ('send', 'wait'):
                errors.append(f'{node_id}: event mode is invalid')
            events = node.get('events')
            if not isinstance(events, list) or not events or (node.get('mode') == 'wait' and len(events) != 1):
                errors.append(f'{node_id}: wait requires one event; send requires at least one event')
            else:
                for event in events:
                    errors.extend(validate_event(event))
                    if not legacy and node.get('mode') == 'wait' and isinstance(event, dict) and ('payload' in event or 'correlationId' in event):
                        errors.append(f'{node_id}: wait criteria belong in wait, not the event reference')
            if not legacy and node.get('mode') == 'wait':
                errors.extend(validate_wait(node.get('wait')))
        if node['kind'] == 'action' and 'action' in node:
            errors.extend(validate_action(node['action']))
    occupied_outputs = set()
    for edge_id, edge in graph['edges'].items():
        if not isinstance(edge, dict) or edge.get('id') != edge_id or not edge_id.strip():
            errors.append(f'{edge_id}: edge identity is invalid')
            continue
        for endpoint in ('from', 'to'):
            item = edge.get(endpoint)
            if not isinstance(item, dict) or not all(isinstance(item.get(field), str) for field in ('nodeId', 'portId')):
                errors.append(f'{edge_id}: endpoint shape is invalid')
            else:
                node = graph['nodes'].get(item['nodeId'])
                if isinstance(node, dict) and node.get('kind') == 'data':
                    errors.append(f'{edge_id}: data nodes cannot have connections')
        start, end = edge.get('from'), edge.get('to')
        if isinstance(start, dict) and isinstance(end, dict) and isinstance(start.get('nodeId'), str) and start['nodeId'] == end.get('nodeId'):
            errors.append(f'{edge_id}: node output cannot connect to its own input')
        if isinstance(start, dict) and all(isinstance(start.get(field), str) for field in ('nodeId', 'portId')):
            output = (start['nodeId'], start['portId'])
            if output in occupied_outputs:
                errors.append(f'{edge_id}: output port may have only one connection')
            occupied_outputs.add(output)
    return errors
