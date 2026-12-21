---
name: red-green-refactor
description: Red-green-refactor for .NET with xUnit. Use for every behaviour change or bug fix in C# code — write a failing test first, see it fail with dotnet test, make it pass with the smallest change, then refactor with tests green.
---

# Red-green-refactor (.NET)

The kit enforces step 1: `test_first_guard` refuses edits to production `.cs` files until this
session has a `dotnet test` run that shows a failing test.

## 1. RED
1. Pick the test project that mirrors the production project (`Shop.Domain` → `Shop.Domain.Tests`).
2. Write one test for one behaviour (bug fix: the test reproduces the bug).
3. Run only it:
   `dotnet test <path/to/X.Tests.csproj> --filter "FullyQualifiedName~<TestClass>.<TestName>"`
4. Confirm it fails **for the expected reason**: an assertion failure, or a compile error for a
   type/member that does not exist yet (CS0246/CS0103/CS1061/...) located in the test file.
   A failure for another reason (wrong setup, typo) is not red — fix the test.

## 2. GREEN
1. Make the smallest production change that passes the test. No extra features.
2. Rerun the filtered test, then the whole test project. All green.
3. `check_edit` builds the project and runs `dotnet format --verify-no-changes` after each edit;
   fix what it reports before moving on.

## 3. REFACTOR
1. Remove duplication, improve names, extract methods — behaviour unchanged.
2. Rerun the tests after each refactoring step.
3. Commit: `test: ...` + `feat|fix: ...` (or one commit), small and focused.

## Never
- delete, skip (`Skip =`), or weaken a test to get green (a removal needs `test-removal: <why>`);
- write production code "to be tested later";
- mock the class under test or EF Core's DbContext.

Report the red line and the green summary in TESTS of the close-report.
