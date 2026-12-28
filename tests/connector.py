"""Optional SDK conformance tests. Requires jsonschema, the application does not."""
import json, sys
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
from jsonschema import Draft202012Validator

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'examples'))
from feed_export import snapshot

schema=json.loads((root/'docs/plugin-feed.schema.json').read_text(encoding='utf-8'))
Draft202012Validator.check_schema(schema)
validator=Draft202012Validator(schema)
validator.validate(json.loads((root/'examples/demo.feed.json').read_text(encoding='utf-8')))
with TemporaryDirectory() as tmp:
    dest=Path(tmp)/'instrument example.feed.json'
    run([sys.executable,'-IB',str(root/'examples/feed_export.py'),str(dest)],check=True)
    data=json.loads(dest.read_text(encoding='utf-8'))
    validator.validate(data)
    data['items'][1]['details']['result']='Second reading'
    snapshot(data['items'],dest)
    before=dest.read_bytes()
    for bad in [[{"id":"a","title":"Another","refs":["a"]}],data['items']*2,
                [{"id":"b","title":" " }],[{"id":"big","title":"A","text":"x"*(4*1024*1024)}]]:
        try:snapshot(bad,dest)
        except ValueError:pass
        else:raise AssertionError('Accepted an invalid input')
        assert dest.read_bytes()==before
    data['items'][0]['details']['command']='ignored'
    assert not validator.is_valid(data)
    dest.write_text('{"different":"program"}',encoding='utf-8')
    try:snapshot([],dest)
    except ValueError:pass
    else:raise AssertionError('Exporter must reject unrelated data')
    assert len(list(Path(tmp).iterdir()))==1
print('Feed SDK: schema, atomic replacement, validation and foreign-file protection OK.')
