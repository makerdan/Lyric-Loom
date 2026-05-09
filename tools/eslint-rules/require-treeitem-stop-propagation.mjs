/**
 * ESLint rule: require-treeitem-stop-propagation
 *
 * Background / rationale
 * ----------------------
 * In a React tree that uses role="treeitem" for keyboard-navigable items,
 * every onKeyDown handler must call e.stopPropagation() for the navigation
 * keys it handles.  Without it, a key event fired on a *nested* treeitem
 * bubbles up and triggers the parent treeitem's handler a second time,
 * silently corrupting focus or state.
 *
 * This class of bug was first introduced (and later caught by a regression
 * test) in FolderTree.tsx: ArrowLeft on a child folder was also triggering
 * the parent folder's ArrowLeft handler, collapsing the parent unexpectedly.
 * The fix (mirroring what handleSongKeyDown already did) was a one-line
 * stopPropagation guard, but the omission was invisible without this rule.
 *
 * What the rule checks
 * --------------------
 * For every JSX opening element that satisfies BOTH conditions:
 *   1. Has a literal role="treeitem" attribute.
 *   2. Has an onKeyDown attribute.
 *
 * …the rule verifies that a call to .stopPropagation() can be statically
 * reached from the handler.  It follows exactly one level of indirection:
 *
 *   a) Inline function/arrow whose body contains stopPropagation → OK.
 *   b) Inline arrow `(e) => namedFn(e, ...)` where namedFn is declared in
 *      the same file and its body contains stopPropagation → OK.
 *   c) Direct identifier reference `onKeyDown={namedFn}` where namedFn is
 *      declared in the same file and its body contains stopPropagation → OK.
 *   d) Any other shape that cannot be statically resolved → flagged (the
 *      developer must either add stopPropagation or add an eslint-disable
 *      with a comment explaining why propagation is safe).
 *
 * Scope: only fires for elements that explicitly carry role="treeitem";
 * does NOT attempt to infer dynamic role values.
 */

/**
 * Recursively check whether an AST subtree contains at least one call of
 * the form `<expr>.stopPropagation(...)`.
 *
 * @param {import("eslint").Rule.Node | null | undefined} node
 * @returns {boolean}
 */
function containsStopPropagation(node) {
  if (!node || typeof node !== "object") return false;

  if (
    node.type === "CallExpression" &&
    node.callee?.type === "MemberExpression" &&
    node.callee.property?.name === "stopPropagation"
  ) {
    return true;
  }

  for (const key of Object.keys(node)) {
    if (key === "parent") continue;
    const child = node[key];
    if (!child || typeof child !== "object") continue;
    if (Array.isArray(child)) {
      if (child.some((c) => c && typeof c === "object" && containsStopPropagation(c))) return true;
    } else if (child.type && containsStopPropagation(child)) {
      return true;
    }
  }
  return false;
}

/**
 * Walk up the scope chain looking for a variable definition named `name`
 * and return the first FunctionDeclaration / ArrowFunctionExpression /
 * FunctionExpression node whose body can be checked.
 *
 * @param {string} name
 * @param {import("eslint").Scope.Scope} scope
 * @returns {import("eslint").Rule.Node | null}
 */
function findFunctionNodeInScope(name, scope) {
  let s = scope;
  while (s) {
    const variable = s.set?.get(name);
    if (variable) {
      for (const def of variable.defs) {
        const n = def.node;
        if (!n) continue;
        // const fn = () => { ... }  →  VariableDeclarator with init = ArrowFunctionExpression
        if (n.type === "VariableDeclarator" && n.init) return n.init;
        // function fn() { ... }
        if (n.type === "FunctionDeclaration") return n;
        // function expression stored via def.node
        if (n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression") return n;
      }
    }
    s = s.upper;
  }
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
export const requireTreeitemStopPropagation = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require onKeyDown handlers on role='treeitem' elements to call " +
        "e.stopPropagation(), preventing key events from bubbling into a " +
        "parent treeitem's handler and causing silent focus/state corruption.",
      url: "See FolderTree.tsx — stopPropagation guard in handleFolderKeyDown and handleSongKeyDown.",
    },
    messages: {
      missingStopPropagation:
        "onKeyDown on a role='treeitem' element must call e.stopPropagation() " +
        "to prevent key events from bubbling into a parent treeitem's handler. " +
        "Add a stopPropagation() call (or use an eslint-disable comment if " +
        "propagation is intentionally allowed for this specific element).",
    },
    schema: [],
  },

  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();

    return {
      JSXOpeningElement(node) {
        // ── 1. Must have role="treeitem" ───────────────────────────────────
        const roleAttr = node.attributes.find(
          (a) => a.type === "JSXAttribute" && a.name?.name === "role",
        );
        if (!roleAttr) return;

        const roleVal = roleAttr.value;
        let role = null;
        if (roleVal?.type === "Literal") {
          role = roleVal.value;
        } else if (
          roleVal?.type === "JSXExpressionContainer" &&
          roleVal.expression?.type === "Literal"
        ) {
          role = roleVal.expression.value;
        }
        if (role !== "treeitem") return;

        // ── 2. Must have onKeyDown ─────────────────────────────────────────
        const keyDownAttr = node.attributes.find(
          (a) => a.type === "JSXAttribute" && a.name?.name === "onKeyDown",
        );
        if (!keyDownAttr?.value) return;

        const container = keyDownAttr.value;
        if (container.type !== "JSXExpressionContainer") return;
        const handlerExpr = container.expression;
        if (!handlerExpr || handlerExpr.type === "JSXEmptyExpression") return;

        const scope = sourceCode.getScope(node);

        // ── 3. Resolve the handler and check for stopPropagation ──────────

        // Case A: inline function / arrow function
        if (
          handlerExpr.type === "ArrowFunctionExpression" ||
          handlerExpr.type === "FunctionExpression"
        ) {
          // A1: body directly contains stopPropagation
          if (containsStopPropagation(handlerExpr.body)) return;

          // A2: body is a single call `namedFn(e, ...)` — follow one level
          const body = handlerExpr.body;
          const calleeExpr =
            body.type === "CallExpression"
              ? body.callee
              : // Block body with a single expression statement
                body.type === "BlockStatement" &&
                  body.body.length === 1 &&
                  body.body[0].type === "ExpressionStatement" &&
                  body.body[0].expression.type === "CallExpression"
                ? body.body[0].expression.callee
                : null;

          if (calleeExpr?.type === "Identifier") {
            const fnNode = findFunctionNodeInScope(calleeExpr.name, scope);
            if (fnNode && containsStopPropagation(fnNode.body)) return;
          }

          context.report({ node: keyDownAttr, messageId: "missingStopPropagation" });
          return;
        }

        // Case B: direct identifier reference  onKeyDown={namedFn}
        if (handlerExpr.type === "Identifier") {
          const fnNode = findFunctionNodeInScope(handlerExpr.name, scope);
          if (fnNode && containsStopPropagation(fnNode.body)) return;

          context.report({ node: keyDownAttr, messageId: "missingStopPropagation" });
          return;
        }

        // Case C: any other shape we cannot statically analyse → flag it
        context.report({ node: keyDownAttr, messageId: "missingStopPropagation" });
      },
    };
  },
};
