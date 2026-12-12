import * as S from "effect/Schema";
import * as K from "@kitchen/contracts";
import original from "../data/recipes.v1.json" with { type: "json" };
import additional from "../data/recipes.extra.json" with { type: "json" };
import foods from "../data/foods.json" with { type: "json" };

const recipes = S.Array(K.Recipe);

S.asserts(recipes, original);

S.asserts(recipes, additional);

// Immutable v1 initial state for replay. Future additions go through ImportRecipes.
export const starter: ReadonlyArray<K.Recipe> = original;

export const additions: ReadonlyArray<K.Recipe> = additional;

S.asserts(S.Array(K.Reference), foods);

export const references: ReadonlyArray<K.Reference> = foods;
