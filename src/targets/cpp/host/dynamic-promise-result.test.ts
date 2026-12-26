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
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<{ value: number }> | null } declare var provider: PromiseProvider'],
      [
        entry,
        'export {}; async function run() { const pending = provider.load(); if (pending === null) return; const result = await pending; const alias = result; result.value = 2; if (alias.value !== 2) throw new Error("identity"); } void run();'
      ]
    ]),
    plugins: [plugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.match(result.source, /hostPromiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
  assert.match(result.source, /writeDocumentField/)
})


test('a dynamic host result adopts a Promise arm inside an optional mixed union', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<{ value: number }> | string | null } declare var provider: PromiseProvider'],
      [
        entry,
        'export {}; async function run() { const pending = provider.load(); if (pending === null || typeof pending === "string") return; const result = await pending; const alias = result; result.value = 2; if (alias.value !== 2) throw new Error("identity"); } void run();'
      ]
    ]),
    plugins: [plugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.match(result.source, /hostPromiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
  assert.match(result.source, /writeDocumentField/)
})


test('a dynamic host result adopts a Promise arm after excluding undefined', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<{ value: number }> | undefined } declare var provider: PromiseProvider'],
      [
        entry,
        'export {}; async function run() { const pending = provider.load(); if (pending === undefined) return; const result = await pending; result.value = 3; } void run();'
      ]
    ]),
    plugins: [plugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.match(result.source, /hostPromiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
})

test('a dynamic host result adopts a Promise arm beside a primitive union arm', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<{ value: number }> | boolean } declare var provider: PromiseProvider'],
      [
        entry,
        'export {}; async function run() { const pending = provider.load(); if (typeof pending === "boolean") return; const result = await pending; result.value = 4; } void run();'
      ]
    ]),
    plugins: [plugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.match(result.source, /hostPromiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
})


const namespacePlugin: CompilerPlugin = {
  name: 'dynamic-host-promise-namespace-result-test',
  instantiate: () => ({
    producers: () => [],
    lower: () => false,
    capabilities: {
      ...noPluginCapabilities,
      hostNamespaceRootDeclarations: [{ declarationName: 'HostPromise', declarationFileName: hostDeclaration }],
      hostNamespaceRootTypes: new Map([['HostPromise', providerCarrier]]),
      hostNamespaces: {
        roots: new Set(['HostPromise']),
        typeofs: new Map(),
        methods: new Map([
          ['HostPromise.load', { kind: 'path', text: 'test::load', result: 'dynamic' }]
        ]),
        properties: new Map(),
        propertySetters: new Map()
      },
      nativeIncludes: new Map([[providerCarrier, '#include "test_promise_provider.hpp"']]),
      hostPreambles: new Map([['test::load', ['#include "test_promise_provider.hpp"']]])
    }
  })
}

test('a dynamic host namespace Promise<Record> result adopts a live record view', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'declare namespace HostPromise { function load(): Promise<{ value: number }> }'],
      [
        entry,
        'export {}; async function run() { const result = await HostPromise.load(); const alias = result; result.value = 2; if (alias.value !== 2) throw new Error("identity"); } void run();'
      ]
    ]),
    plugins: [namespacePlugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.match(result.source, /hostPromiseFromDynamic/)
  assert.match(result.source, /makeDocumentViewWithOrigin/)
  assert.match(result.source, /writeDocumentField/)
})


test('a dynamic host member Promise<void> result requires an actual promise or thenable', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'interface PromiseProvider { load(): Promise<void> } declare var provider: PromiseProvider'],
      [entry, 'export {}; async function run() { await provider.load(); } void run();']
    ]),
    plugins: [plugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.ok(result.source.includes('hostPromiseFromDynamic('))
})

test('a dynamic host namespace Promise<void> result requires an actual promise or thenable', () => {
  const result = compile({
    rootFileNames: [entry, hostDeclaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [hostDeclaration, 'declare namespace HostPromise { function load(): Promise<void> }'],
      [entry, 'export {}; async function run() { await HostPromise.load(); } void run();']
    ]),
    plugins: [namespacePlugin]
  })

  assert.ok(result.certificate, JSON.stringify([result.diagnostics.diagnostics, result.refusals, result.emissionRefusals, result.loweringBlockers]))
  assert.deepEqual(result.loweringBlockers, [])
  assert.deepEqual(result.emissionRefusals, [])
  assert.ok(result.source)
  assert.ok(result.source.includes('hostPromiseFromDynamic('))
})
