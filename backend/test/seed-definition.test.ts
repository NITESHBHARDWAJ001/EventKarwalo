import { formDefinitionSchema } from "../src/modules/forms/form-definition";
import { REGISTRATION_DEFINITION } from "../prisma/seed-demo";
import { test } from "node:test"; import assert from "node:assert/strict";
test("seeded registration form is a valid definition", () => { assert.ok(formDefinitionSchema.safeParse(REGISTRATION_DEFINITION).success); });
