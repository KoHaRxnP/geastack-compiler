import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { compile } from '../../../compiler.js'
import { noPluginCapabilities, type CompilerPlugin } from '../../../plugins/model.js'

const entry = resolve('test/runtime/dynamic-host-promise-result-probe.ts')
const hostDeclaration = resolve('test/fixtures/dynamic-host-promise-result.d.ts')
const providerCarrier = 'test::PromiseProvider'

const plugin: CompilerPlugin = {
  name: 'dynamic-host-promise-result-test',
  instantiate: () => ({
    producers: () => [],
    lower: () => false,
    capabilities: {
      ...noPluginCapabilities,
      nativeTypesByDeclaration: new Map([
        ['PromiseProvider', { declarationName: 'PromiseProvider', declarationFileName: hostDeclaration, native: providerCarrier }]
      ]),
      hostSingletonDeclarations: new Map([['provider', { declarationName: 'provider', declarationFileName: hostDeclaration }]]),
      hostMethodBindings: new Map([
        [hostDeclaration, new Map([['PromiseProvider.load', { protocol: providerCarrier, member: 'load' }]])]
      ]),
      hostMembers: new Map([
        [providerCarrier + '.load', { kind: 'method', arity: 0, emit: 'test::load({receiver})', result: 'dynamic' }]
      ]),
      nativeIncludes: new Map([[providerCarrier, '#include "test_promise_provider.hpp"']]),
      hostPreambles: new Map([['test::load({receiver})', ['#include "test_promise_provider.hpp"']]])
    }
  })
}

test('a dynamic host Promise<Record> result adopts a live record view', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<{ value: number }> } declare var provider: PromiseProvider'],
      [
        entry,
        'export {}; async function run() { const result = await provider.load(); const alias = result; result.value = 2; if (alias.value !== 2) throw new Error("identity"); } void run();'
      ]
    ]),
    plugins: [plugin]
  })

  assert.ok(result.source, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.match(result.source, /promiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
  assert.match(result.source, /writeDocumentField/)
})
