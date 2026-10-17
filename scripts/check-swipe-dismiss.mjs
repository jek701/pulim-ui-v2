import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/swipeDismiss.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { shouldDismissSheet } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

assert.equal(shouldDismissSheet(80, 0), true, 'a deliberate long pull closes');
assert.equal(shouldDismissSheet(10, 0), false, 'returning below the threshold cancels');
assert.equal(shouldDismissSheet(80, -0.5), false, 'reversing upward cancels even above the threshold');
assert.equal(shouldDismissSheet(24, 0.5), true, 'a short downward flick closes');
assert.equal(shouldDismissSheet(24, 0), false, 'a paused short pull returns to rest');
assert.equal(shouldDismissSheet(3, 2), false, 'tiny pointer noise never closes');
assert.equal(shouldDismissSheet(72, 0), true, 'the distance boundary is inclusive');
assert.equal(shouldDismissSheet(71, 0), false, 'below the distance boundary stays open');
assert.equal(shouldDismissSheet(20, -1), false, 'an upward flick never closes');
console.log('Swipe-dismiss checks passed (9 cases).');
