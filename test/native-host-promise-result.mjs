import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { compile } from '../dist/compiler.js'
import { noPluginCapabilities } from '../dist/plugins/model.js'
import { nativeOptimization } from '../scripts/native-optimization.mjs'
import { executableSuffix } from './executable-suffix.mjs'

const root = resolve(import.meta.dirname, '..')
const output = resolve(root, 'measurements/cxx-host-promise-result')
const runtime = resolve(root, 'src/targets/cpp/runtime')
mkdirSync(output, { recursive: true })

const entry = resolve(root, 'test/runtime/dynamic-host-promise-result-probe.ts')
const declaration = resolve(root, 'test/fixtures/dynamic-host-promise-result.d.ts')
const carrier = 'test::PromiseProvider'

const header = [
  '#pragma once',
  '#include "gea_runtime.h"',
  '',
  'namespace test {',
  'struct PromiseProvider {};',
  'inline PromiseProvider provider;',
  'inline gea::Ref<gea::Dictionary<gea::Value>> lastDocument;',
  '',
  'inline gea::Value makePromiseResult(double initial) {',
  '  lastDocument = gea::makeRef<gea::Dictionary<gea::Value>>();',
  '  lastDocument->setProperty("value", gea::Value::box(gea::Value::Tag::Number, initial));',
  '  gea::Promise<gea::Value> promise;',
  '  promise.resolve(gea::Value::box(gea::Value::Tag::Object, lastDocument));',
  '  return gea::Value::box(gea::Value::Tag::Object, promise);',
  '}',
  '',
  'template <typename Receiver>',
  'inline gea::Value load(Receiver&&) { return makePromiseResult(1.0); }',
  'inline gea::Value loadNamespace() { return makePromiseResult(1.0); }',
  'inline gea::Value resolveThenable(void*, gea::Value resolve, gea::Value reject) {',
  '  resolve.callWithReceiver(gea::Value(), { gea::Value::box(gea::Value::Tag::Object, lastDocument) });',
  '  reject.callWithReceiver(gea::Value(), { gea::Value::box(gea::Value::Tag::String, std::string("late rejection")) });',
  '  return gea::Value();',
  '}',
  'inline gea::Value makeThenableResult(double initial) {',
  '  lastDocument = gea::makeRef<gea::Dictionary<gea::Value>>();',
  '  lastDocument->setProperty("value", gea::Value::box(gea::Value::Tag::Number, initial));',
  '  gea::Value thenable = gea::Value::object();',
  '  gea::CallableObject<gea::Value(gea::Value, gea::Value)> then(&resolveThenable, nullptr);',
  '  thenable.setProperty(gea::PropertyKey::string("then"), gea::Value::box(gea::Value::Tag::Function, then));',
  '  return thenable;',
  '}',
  'template <typename Receiver>',
  'inline gea::Value loadThenable(Receiver&&) { return makeThenableResult(1.0); }',
  'inline gea::Value rejectThenable(void*, gea::Value, gea::Value reject) {',
  '  reject.callWithReceiver(gea::Value(), { gea::Value::box(gea::Value::Tag::String, std::string("thenable rejection")) });',
  '  return gea::Value();',
  '}',
  'inline gea::Value makeRejectingThenable() {',
  '  gea::Value thenable = gea::Value::object();',
  '  gea::CallableObject<gea::Value(gea::Value, gea::Value)> then(&rejectThenable, nullptr);',
  '  thenable.setProperty(gea::PropertyKey::string("then"), gea::Value::box(gea::Value::Tag::Function, then));',
  '  return thenable;',
  '}',
  'inline gea::Value makeRejectedPromise() {',
  '  auto promise = gea::Promise<gea::Value>::rejected_with(std::make_exception_ptr(std::runtime_error("host promise rejection")));',
  '  return gea::Value::box(gea::Value::Tag::Object, promise);',
  '}',
  'inline gea::Value makeVoidPromise() {',
  '  gea::Promise<void> promise = gea::Promise<void>::settled_value();',
  '  return gea::Value::box(gea::Value::Tag::Object, promise);',
  '}',
  'template <typename Receiver>',
  'inline gea::Value loadVoid(Receiver&&) { return makeVoidPromise(); }',
  '}  // namespace test',
  ''
].join('\n')

writeFileSync(resolve(output, 'test_promise_provider.hpp'), header)

const memberPlugin = {
  name: 'native-dynamic-host-promise-member',
  instantiate: () => ({
    producers: () => [],
    lower: () => false,
    capabilities: {
      ...noPluginCapabilities,
      nativeTypesByDeclaration: new Map([
        ['PromiseProvider', { declarationName: 'PromiseProvider', declarationFileName: declaration, native: carrier }]
      ]),
      hostSingletonDeclarations: new Map([['provider', { declarationName: 'provider', declarationFileName: declaration }]]),
      hostMethodBindings: new Map([
        [declaration, new Map([
          ['PromiseProvider.load', { protocol: carrier, member: 'load' }],
          ['PromiseProvider.loadVoid', { protocol: carrier, member: 'loadVoid' }],
          ['PromiseProvider.loadThenable', { protocol: carrier, member: 'loadThenable' }]
        ])]
      ]),
      hostMembers: new Map([
        [carrier + '.load', { kind: 'method', arity: 0, emit: 'test::load({receiver})', result: 'dynamic' }],
        [carrier + '.loadVoid', { kind: 'method', arity: 0, emit: 'test::loadVoid({receiver})', result: 'dynamic' }],
        [carrier + '.loadThenable', { kind: 'method', arity: 0, emit: 'test::loadThenable({receiver})', result: 'dynamic' }]
      ]),
      nativeIncludes: new Map([[carrier, '#include "test_promise_provider.hpp"']]),
      hostPreambles: new Map([
        ['test::load({receiver})', ['#include "test_promise_provider.hpp"']],
        ['test::loadVoid({receiver})', ['#include "test_promise_provider.hpp"']],
        ['test::loadThenable({receiver})', ['#include "test_promise_provider.hpp"']]
      ])
    }
  })
}

const namespacePlugin = {
  name: 'native-dynamic-host-promise-namespace',
  instantiate: () => ({
    producers: () => [],
    lower: () => false,
    capabilities: {
      ...noPluginCapabilities,
      hostNamespaceRootDeclarations: [{ declarationName: 'HostPromise', declarationFileName: declaration }],
      hostNamespaceRootTypes: new Map([['HostPromise', carrier]]),
      hostNamespaces: {
        roots: new Set(['HostPromise']),
        typeofs: new Map(),
        methods: new Map([['HostPromise.load', { kind: 'path', text: 'test::loadNamespace', result: 'dynamic' }]]),
        properties: new Map(),
        propertySetters: new Map()
      },
      nativeIncludes: new Map([[carrier, '#include "test_promise_provider.hpp"']]),
      hostPreambles: new Map([['test::loadNamespace', ['#include "test_promise_provider.hpp"']]])
    }
  })
}

const cases = [
  {
    name: 'host-member',
    plugin: memberPlugin,
    declarationText: 'interface PromiseProvider { load(): Promise<{ value: number }> } declare var provider: PromiseProvider',
    entryText: 'const result = await provider.load(); result.value = 2;',
    expected: 2
  },
  {
    name: 'host-namespace',
    plugin: namespacePlugin,
    declarationText: 'declare namespace HostPromise { function load(): Promise<{ value: number }> }',
    entryText: 'const result = await HostPromise.load(); result.value = 3;',
    expected: 3
  },
  {
    name: 'host-member-thenable',
    plugin: memberPlugin,
    declarationText: 'interface PromiseProvider { loadThenable(): Promise<{ value: number }> } declare var provider: PromiseProvider',
    entryText: 'const result = await provider.loadThenable(); result.value = 4;',
    expected: 4
  },
  {
    name: 'host-member-thenable-union',
    plugin: memberPlugin,
    declarationText: 'interface PromiseProvider { loadThenable(): Promise<{ value: number }> | string | null } declare var provider: PromiseProvider',
    entryText: 'const pending = provider.loadThenable(); if (pending === null || typeof pending === "string") throw new Error("unexpected host result"); const result = await pending; result.value = 5;',
    expected: 5
  },
  {
    name: 'host-member-void',
    plugin: memberPlugin,
    declarationText: 'interface PromiseProvider { loadVoid(): Promise<void> } declare var provider: PromiseProvider',
    entryText: 'await provider.loadVoid();',
    expected: null
  }
]

for (const item of cases) {
  const result = compile({
    rootFileNames: [entry, declaration],
    projectFileName: null,
    sourceOverlay: new Map([
      [declaration, item.declarationText],
      [entry, item.entryText]
    ]),
    plugins: [item.plugin]
  })

  assert.ok(
    result.certificate && result.source,
    item.name + ': ' + JSON.stringify({
      diagnostics: result.diagnostics.diagnostics,
      refusals: result.refusals,
      emissionRefusals: result.emissionRefusals,
      loweringBlockers: result.loweringBlockers
    })
  )
  assert.deepEqual(result.loweringBlockers, [], item.name)
  assert.deepEqual(result.emissionRefusals, [], item.name)
  assert.ok(result.source.includes('hostPromiseFromDynamic'), item.name + ': missing host promise adoption')
  if (item.expected !== null) {
    assert.ok(result.source.includes('makeDocumentViewWithOrigin'), item.name + ': missing origin-preserving record view')
    assert.ok(result.source.includes('writeDocumentField'), item.name + ': missing live record writes')
  }

  const cpp = resolve(output, item.name + '.cpp')
  const binary = resolve(output, item.name + executableSuffix)
  writeFileSync(
    cpp,
    result.source +
      '\nint main() {\n' +
      '  __gea_top_level();\n' +
      '  try { (void)gea::detail::hostPromiseFromDynamic<double>(test::makeRejectedPromise()).awaited(); return 43; } catch (...) {}\n' +
      '  try { (void)gea::detail::hostPromiseFromDynamic<double>(test::makeRejectingThenable()).awaited(); return 44; } catch (...) {}\n' +
      '  try { (void)gea::detail::hostPromiseFromDynamic<double>(gea::Value::box(gea::Value::Tag::Number, 1.0)).awaited(); return 45; } catch (...) {}\n' +
      (item.expected === null ? '' :
        '  if (!test::lastDocument) return 41;\n' +
        '  if (test::lastDocument->read("value").as<double>() != ' + item.expected + '.0) return 42;\n') +
      '  return 0;\n}\n'
  )

  execFileSync(
    process.env.CXX ?? 'clang++',
    [
      '-std=c++20',
      ...nativeOptimization('correctness'),
      '-fsanitize=address,undefined',
      '-I' + runtime,
      cpp,
      '-o',
      binary
    ],
    { stdio: 'inherit', env: { ...process.env, TMPDIR: output } }
  )
  execFileSync(binary, [], { stdio: 'inherit', env: { ...process.env, UBSAN_OPTIONS: 'halt_on_error=1' } })
  console.log(item.expected === null
    ? item.name + ': generated C++ adopted and awaited the host Promise<void>'
    : item.name + ': generated C++ adopted the host promise and mutated the original record')
}
