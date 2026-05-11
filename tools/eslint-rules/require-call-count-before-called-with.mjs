/**
 * ESLint rule: require-call-count-before-called-with
 *
 * Background / rationale
 * ----------------------
 * Task #454 manually audited seven test files to find two places where a
 * refund-mock assertion silently passed even though the spy was never called.
 * The root cause: the test only asserted `.toHaveBeenCalledWith(...)` but
 * never asserted a call count, so if the spy was not called at all, the
 * `.toHaveBeenCalledWith` assertion was vacuously skipped by vitest.
 *
 * This rule automates that audit across the entire test suite and prevents
 * future regressions in any file, not just the refund paths.
 *
 * What the rule checks
 * --------------------
 * (1) Within every `it()` or `test()` callback body, any expression of the form
 *
 *   expect(<spy>).toHaveBeenCalledWith(...)
 *
 * must be preceded — somewhere earlier in the same block — by a call-count
 * assertion for the SAME spy:
 *
 *   expect(<spy>).toHaveBeenCalledOnce()
 *   expect(<spy>).toHaveBeenCalledTimes(<n>)
 *   expect(<spy>).not.toHaveBeenCalled()
 *
 * (2) The same requirement applies to `toHaveBeenCalledWith` calls nested
 * directly inside a `waitFor()` or `vi.waitFor()` callback body.  Without a
 * preceding call-count guard in the same `waitFor` block the assertion will
 * time out rather than fail fast with a clear message when the spy is never
 * called.
 *
 * "Same spy" is determined by the source text of the argument to `expect()`,
 * so `expect(vi.mocked(fn))` and `expect(vi.mocked(fn))` match, but
 * `expect(mockA)` and `expect(mockB)` do not.
 *
 * Scope: fires inside `it()` / `test()` callback bodies AND inside
 * `waitFor()` / `vi.waitFor()` callback bodies.
 * Does NOT check `beforeEach`, `describe`, or module-level code.
 */

/**
 * Walk up the MemberExpression chain to find the innermost `expect(arg)`
 * call and return the source text of `arg`.
 *
 * Handles chains like:
 *   expect(spy).toHaveBeenCalledWith(...)
 *   expect(spy).not.toHaveBeenCalled()
 *   expect(vi.mocked(spy)).toHaveBeenCalledOnce()
 *
 * @param {import("eslint").Rule.Node} callNode  The outer CallExpression
 * @param {import("eslint").SourceCode} sourceCode
 * @returns {string | null}
 */
function getExpectArgText(callNode, sourceCode) {
  let cur = callNode.callee;
  while (cur && cur.type === "MemberExpression") {
    cur = cur.object;
  }
  if (
    cur &&
    cur.type === "CallExpression" &&
    cur.callee?.type === "Identifier" &&
    cur.callee.name === "expect" &&
    cur.arguments.length > 0
  ) {
    return sourceCode.getText(cur.arguments[0]);
  }
  return null;
}

/**
 * Return the terminal method name from a chained call.
 * For `expect(spy).toHaveBeenCalledWith(...)`, returns `"toHaveBeenCalledWith"`.
 * For `expect(spy).not.toHaveBeenCalled()`, returns `"toHaveBeenCalled"`.
 *
 * @param {import("eslint").Rule.Node} callNode
 * @returns {string | null}
 */
function getChainMethod(callNode) {
  if (callNode.callee?.type === "MemberExpression") {
    return callNode.callee.property.name;
  }
  return null;
}

/**
 * Return true when the node is `expect(spy).not.toHaveBeenCalled()` —
 * i.e. the chain has a `.not.` segment immediately before the terminal method.
 *
 * @param {import("eslint").Rule.Node} callNode
 * @returns {boolean}
 */
function isNegativeCallCheck(callNode) {
  const callee = callNode.callee;
  if (callee?.type !== "MemberExpression") return false;
  if (callee.property.name !== "toHaveBeenCalled") return false;
  const obj = callee.object;
  return obj?.type === "MemberExpression" && obj.property.name === "not";
}

/**
 * Return true when `callNode` is one of the recognised call-count assertions:
 *   .toHaveBeenCalledOnce()
 *   .toHaveBeenCalledTimes(<n>)
 *   .not.toHaveBeenCalled()
 *
 * @param {import("eslint").Rule.Node} callNode
 * @returns {boolean}
 */
function isCallCountAssertion(callNode) {
  const method = getChainMethod(callNode);
  return (
    method === "toHaveBeenCalledOnce" ||
    method === "toHaveBeenCalledTimes" ||
    isNegativeCallCheck(callNode)
  );
}

/**
 * Unwrap an ExpressionStatement to its root CallExpression, also unwrapping
 * a top-level `await` so `await expect(spy).toHaveBeenCalledOnce()` is
 * handled correctly.
 *
 * @param {import("eslint").Rule.Node} stmt
 * @returns {import("eslint").Rule.Node | null}
 */
function getRootCallExpr(stmt) {
  if (stmt.type !== "ExpressionStatement") return null;
  let e = stmt.expression;
  if (e.type === "AwaitExpression") e = e.argument;
  return e?.type === "CallExpression" ? e : null;
}

/**
 * If `exprStmt` is a DIRECT child of an `it()` or `test()` callback
 * BlockStatement, return that BlockStatement. Otherwise return null.
 *
 * "Direct child" means: the ExpressionStatement's parent is the BlockStatement
 * that is the body of the `it()`/`test()` callback — with no intervening
 * function boundary. Assertions nested inside `waitFor(...)`, `act(...)`, or
 * any other callback are not flagged by this check (those are handled
 * separately by findWaitForBody).
 *
 * @param {import("eslint").Rule.Node} exprStmt  An ExpressionStatement node
 * @returns {import("eslint").Rule.Node | null}   BlockStatement or null
 */
function findDirectItBody(exprStmt) {
  const block = exprStmt.parent;
  if (!block || block.type !== "BlockStatement") return null;

  const fn = block.parent;
  if (!fn || (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression")) {
    return null;
  }

  const call = fn.parent;
  if (
    !call ||
    call.type !== "CallExpression" ||
    call.callee?.type !== "Identifier" ||
    (call.callee.name !== "it" && call.callee.name !== "test") ||
    !call.arguments ||
    call.arguments.length < 2 ||
    call.arguments[1] !== fn
  ) {
    return null;
  }

  return block;
}

/**
 * If `exprStmt` is a DIRECT child of a `waitFor()` or `vi.waitFor()` callback
 * BlockStatement, return that BlockStatement. Otherwise return null.
 *
 * Both @testing-library/react's `waitFor` and Vitest's `vi.waitFor` are
 * matched.  The guard must appear in the same `waitFor` block because
 * `waitFor` retries until all assertions in its callback pass — a preceding
 * count guard inside the same block ensures a clear failure message when the
 * spy was never called instead of a timeout.
 *
 * @param {import("eslint").Rule.Node} exprStmt  An ExpressionStatement node
 * @returns {import("eslint").Rule.Node | null}   BlockStatement or null
 */
function findWaitForBody(exprStmt) {
  const block = exprStmt.parent;
  if (!block || block.type !== "BlockStatement") return null;

  const fn = block.parent;
  if (!fn || (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression")) {
    return null;
  }

  const call = fn.parent;
  if (
    !call ||
    call.type !== "CallExpression" ||
    !call.arguments ||
    !call.arguments.some((a) => a === fn)
  ) {
    return null;
  }

  const callee = call.callee;

  // waitFor(...)
  if (callee.type === "Identifier" && callee.name === "waitFor") {
    return block;
  }

  // vi.waitFor(...)
  if (
    callee.type === "MemberExpression" &&
    callee.object?.type === "Identifier" &&
    callee.object.name === "vi" &&
    callee.property?.type === "Identifier" &&
    callee.property.name === "waitFor"
  ) {
    return block;
  }

  return null;
}

/**
 * Check whether `block` contains a call-count assertion for `spyText` that
 * appears strictly before `nodeStart` (source offset).
 *
 * @param {import("eslint").Rule.Node[]} stmts     The body of the block
 * @param {string} spyText                          Source text of the spy arg
 * @param {number} nodeStart                        Start offset of the calledWith node
 * @param {import("eslint").SourceCode} sourceCode
 * @returns {boolean}
 */
function blockHasGuardBefore(stmts, spyText, nodeStart, sourceCode) {
  return stmts.some((stmt) => {
    const stmtEnd = stmt.range?.[1] ?? stmt.end;
    if (stmtEnd > nodeStart) return false;
    const expr = getRootCallExpr(stmt);
    if (!expr) return false;
    if (!isCallCountAssertion(expr)) return false;
    return getExpectArgText(expr, sourceCode) === spyText;
  });
}

/** @type {import("eslint").Rule.RuleModule} */
export const requireCallCountBeforeCalledWith = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require a call-count assertion (toHaveBeenCalledOnce, toHaveBeenCalledTimes, or " +
        "not.toHaveBeenCalled) to precede every toHaveBeenCalledWith for the same spy " +
        "within the same it() block or waitFor() callback. Prevents assertions that " +
        "silently pass (or time out) when a spy was never called.",
    },
    messages: {
      missingCallCount:
        "expect({{ spy }}).toHaveBeenCalledWith(...) must be preceded by a call-count " +
        "assertion (toHaveBeenCalledOnce, toHaveBeenCalledTimes, or not.toHaveBeenCalled) " +
        "for the same spy within the same it() block or waitFor() callback.",
    },
    schema: [],
  },

  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();

    return {
      CallExpression(node) {
        if (getChainMethod(node) !== "toHaveBeenCalledWith") return;

        const spyText = getExpectArgText(node, sourceCode);
        if (!spyText) return;

        const exprStmt = node.parent;
        if (!exprStmt || exprStmt.type !== "ExpressionStatement") return;

        const nodeStart = node.range?.[0] ?? node.start;

        // Check 1: direct it()/test() callback body
        const itBody = findDirectItBody(exprStmt);
        if (itBody) {
          if (!blockHasGuardBefore(itBody.body, spyText, nodeStart, sourceCode)) {
            context.report({
              node,
              messageId: "missingCallCount",
              data: { spy: spyText },
            });
          }
          return;
        }

        // Check 2: waitFor() / vi.waitFor() callback body
        const waitForBody = findWaitForBody(exprStmt);
        if (waitForBody) {
          if (!blockHasGuardBefore(waitForBody.body, spyText, nodeStart, sourceCode)) {
            context.report({
              node,
              messageId: "missingCallCount",
              data: { spy: spyText },
            });
          }
        }
      },
    };
  },
};
