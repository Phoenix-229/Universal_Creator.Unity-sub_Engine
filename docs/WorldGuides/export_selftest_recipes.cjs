// UC repair 29: freeze the actual guide recipes for isolated runtime acceptance.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.resolve(__dirname, '../..');
const source = require('./world_recipes.cjs');
const target = path.join(root, 'Assets/UniverseCreator/Core/Editor/Diagnostics/Fixtures/guide_worlds.json');
const payload = JSON.stringify(source, null, 2) + '\n';
fs.mkdirSync(path.dirname(target), {recursive: true});
fs.writeFileSync(target, payload, 'utf8');
console.log(JSON.stringify({target, worlds: source.worlds.length, sha256: crypto.createHash('sha256').update(payload).digest('hex')}));
