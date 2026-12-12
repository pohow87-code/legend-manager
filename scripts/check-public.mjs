import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'

for (const root of ['public', 'dist']) {
  const files = await readdir(root, { recursive: true })
  assert.equal(files.some(name => /\.(xlsx?|zip)$|private|personal|external|\.har|conversion|backup/i.test(name)), false)
  const data = JSON.parse(await readFile(root + '/game-data.json', 'utf8'))
  assert.deepEqual(Object.keys(data).sort(), ['batters', 'legends', 'pitchers', 'seedVersion'])
  assert.equal(data.legends.length, 74)
  assert.equal(data.batters.length, 46)
  assert.equal(data.pitchers.length, 7)
  assert.equal(data.legends.filter(row => row.name === '오승환' && row.team === '삼성').length, 1)
  for (const row of data.legends) {
    assert.deepEqual(Object.keys(row).sort(), ['id','materials','name','position','scout','sourceRefs','team'])
    assert.equal(row.materials.filter(item => item.kind === 'player').length, 6)
    assert.equal(row.materials.filter(item => item.kind === 'coach').length, 2)
    for (const item of row.materials) {
      assert.deepEqual(Object.keys(item).sort(), [...(item.grade ? ['grade'] : []),'hist','id','kind','mileage','name','rawLabel','sourceRefs','suffix','team','year'])
    }
  }
}
console.log('Public files checked: 74 legends, 46 batters, 7 pitcher rows. No private source files or state fields.')
