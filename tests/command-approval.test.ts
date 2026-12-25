import assert from 'node:assert/strict'
import test from 'node:test'
import { checkCommandApproval } from '../src/main/lib/ai/tools/commandApproval'

const filter = { allowedCommandPrefixes: ['echo', 'date'], deniedCommandPrefixes: ['date', 'a.b'] }

test('黑名单匹配整条命令，优先于允许的前缀', () => {
  for (const separator of [' && ', ' || ', '; ', ' | ', '\n']) {
    const result = checkCommandApproval(`echo ok${separator}date +%F`, filter)
    assert.equal(result.needsApproval, true)
    assert.match(result.reason ?? '', /黑名单关键词「date」/)
  }
  assert.equal(checkCommandApproval('date', filter).needsApproval, true)
})

test('按字面子串匹配，包括参数和引号中的内容，区分大小写', () => {
  assert.equal(checkCommandApproval('echo "update"', filter).needsApproval, true)
  assert.equal(checkCommandApproval('echo a.b', filter).needsApproval, true)
  assert.equal(checkCommandApproval('echo axb DATE', filter).needsApproval, false)
})

test('白名单仍只匹配开头，未命中时要求手动批准', () => {
  assert.equal(checkCommandApproval('  echo ok', filter).needsApproval, false)
  assert.equal(checkCommandApproval('pwd; echo ok', filter).needsApproval, true)
})
