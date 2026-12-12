// Diff rules (tools/oxlint/anti-slop/diff-rules): fail CI when the decision model is unreachable,
// instead of passing without judging the diff. Vendored upstream copies are not ours to judge.
export default {
  ci: "fail",
  exclude: ["tools/oxlint/**", ".agents/skills/effect-program-design/**"],
};
