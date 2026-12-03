# UC_PERF_PLAN.md — Universe Creator performance investigation (binding plan)

This file is the contract for the task. The prompt tells you WHAT to find out. This file tells you HOW, and what you must never do.
If the prompt and this file disagree, STOP and ask the user. Do not pick one yourself.

---

## 1. Hard rules (violating any of these invalidates the whole report)

1. **No assumptions.** If a fact is not read from a file, produced by a command you ran, or measured by you, it is UNVERIFIED. Say so. Never fill a gap with a plausible guess.
2. **Every claim carries evidence.** Evidence means one of: `file:line` you opened this session, the exact command and its output, or a measured number with the method and run count. No evidence = do not state it as fact.
3. **Label every number** `MEASURED`, `ESTIMATED` or `UNVERIFIED`. An ESTIMATED number must show its basis and arithmetic.
4. **Never say "compiled", "passes", "bit-exact", "faster" or "no cons" unless you ran the check in this session and can show the result.** "I expect" and "should" are not results.
5. **Do not edit, commit, push, move or delete anything in the project.** All experiment code lives only in `.work/UC_perf_experiments/`. Run `git status` at the start and the end and show both outputs; they must match except for that folder.
6. **Do not change what the user decided:** no Burst, no Unity.Mathematics, C++ never calls Unity APIs, C# owns Terrain/TerrainData/scheduling/memory budget/water, no loss of terrain detail or sample count, no native code in player builds.
7. **Do not change terrain output silently.** Any change that alters a single height value must be reported separately with how many samples differ and by how much.
8. **If a check fails, report the failure.** Do not retry with different settings until it passes and then report only the pass. Report every attempt, including the failed ones.
9. **If you cannot do something** (no profiler, not enough RAM, Unity will not start), say exactly what blocked you and stop that step. Do not substitute a different measurement and present it as the requested one.
10. **Do not trust this file's facts.** Section 3 lists facts from earlier analysis. Re-verify each one before you rely on it, and mark it CONFIRMED, REJECTED or UNCLEAR with your own evidence.
11. **One change at a time.** Measure each change alone, then combined. Never bundle changes and report a single number.
12. **No extrapolation without saying so.** A 400-chunk or 900-chunk figure is ESTIMATED; show the basis.

## 2. Forbidden phrasing (unless backed by evidence in the same sentence)

"should work", "probably fixed", "no cons", "zero cost", "fully compatible", "identical" (without a hash comparison), "verified" (without the command), "as expected", "works on all platforms".

## 3. Facts to RE-VERIFY (source and confidence given — none are proven)

| # | Fact | Where it came from | How to verify |
|---|---|---|---|
| F1 | `MooreCross` allocates `new float[9]` per construction and per operator; `CreateTorrents` builds about 6 per cell. `Cross` is a plain 5-float struct (no allocation). | Read in `Erosion.cs` (struct MooreCross ~line 215; CreateTorrents ~line 440) by a previous reviewer | Open the file, count allocations per cell, then measure GC allocation in a profiler |
| F2 | `SetOrder` calls `Array.Sort(keys, order)` on a new `float[]` every hydraulic iteration (~263,169 elements at 513) | Read in `Erosion.cs` (~lines 409-418) | Open the file; measure sort time per iteration |
| F3 | Thermal erosion uses 8 neighbours per cell with `heights.arr` field reads and small lookup arrays; scratch arrays are hoisted out of the loop | Read in `Erosion.cs` (~lines 628-740) | Open the file; time one 513 pass in the Editor |
| F4 | No thread-priority setting was found in `WorldGenerationScheduler*.cs` | A text search by a previous reviewer; not confirmed to be exhaustive | Search the whole project for `ThreadPriority`, `Priority`, `SetMaxThreads` and report every hit |
| F5 | The test scene had Max Concurrent Chunks = 1, Generated Payload Budget 1536 MiB | User screenshot, 25 Nov | Read the scene/inspector values now |
| F6 | The 36-chunk rebuild went 24m23s to 19m22s after reuse of identical graph work; ~864 CPU-seconds in four noise/erosion nodes, ~234 s thermal | Another AI's report to the user; not independently checked | Reproduce, or mark UNVERIFIED |
| F7 | C++ thermal 513x513 pass: 6.76 ms vs C# 27.27 ms; C++ fails parity; mismatch reproduced in standalone Mono with 32-bit float optimisation off | Another AI's report; not independently checked | Re-run both; record the first mismatching sample index and values |
| F8 | Unity's documentation says a native plug-in that Unity has loaded cannot be unloaded without restarting Unity, and native plug-ins are single-OS and (per build) single-CPU | Unity manual, "Import and configure plug-ins" | Re-read the manual for the Unity version in use; then test manual `LoadLibrary`/`FreeLibrary` and report what really happens |
| F9 | In the shipped Unity versions, Array.Sort tie order is runtime-specific (Mono vs .NET) | General knowledge, not verified for this project | Test: sort the same data with equal keys in the Editor and in the standalone runtime and compare |
| F10 | A five-file patch (live memory budget, progressive reveal, worker overlap, diagnostics) was delivered earlier and may or may not be applied | Prior session | `git log` and `git diff` on those files; say what is actually in the tree |

## 4. Phases and gates (do not start a phase until the previous gate is passed)

**Phase 0 — Environment.** Record: Unity version, scripting backend, OS, CPU model and core count, total and free RAM, power mode, project commit, `git status` output. Gate: all recorded. If free RAM is below the project's launch floor, say so and do not run the full rebuild.

**Phase 1 — Verify facts.** Go through F1 to F10. Gate: every row marked CONFIRMED / REJECTED / UNCLEAR with evidence.

**Phase 2 — Profile the current system.** One full 36-chunk Green Coast rebuild, same graph, same seed. Capture per node and per stage: wall time, CPU time, managed allocation bytes, GC count and GC time, main-thread time, peak working set. Include hydrology, drainage, chunk save, native commit, wireframe, water. Repeat at least 3 times if time allows (otherwise state N=1 and that variance is unknown). Gate: top 15 cost centres tabulated.

**Phase 3 — Option A: improved C#.** Changes A1 to A6 from the prompt, each in `.work/UC_perf_experiments/`. For each: before/after time, before/after allocation, GC, bit-exact check (hash of every chunk's heights vs current output), Editor responsiveness. Gate: each change has its own row; any hash mismatch is flagged and sized.

**Phase 4 — Option B: hybrid.** Start from Option A. C++ only for kernels that are still slow after Option A. Requirements: unchanged C# signatures with automatic fallback; C# owns buffers; native code validates sizes and writes only to caller-owned buffers; no native allocation C# must free; no native threads outliving a call; cancellation between passes; no fast-math, no FMA contraction, same operation order. Parity must be tested against C# results produced INSIDE the Unity Editor. Test manual DLL load/unload. Confirm the DLL is excluded from Android and standalone players with the importer settings and a test build. Gate: each kernel has parity pass/fail with the first mismatch if any.

**Phase 5 — Cost audit.** For A and B, every cost (crash risk, DLL lock, platform coverage, two-copy maintenance, parity drift, build tooling and signing, debugging, thread or domain-reload hangs): REMOVED / REDUCED / REMAINS, with evidence. If a cost cannot be removed, say so.

**Phase 6 — Self-audit (mandatory before reporting).** Build a claims ledger: every sentence in your report that states a fact, with its evidence reference. Delete or relabel any claim without evidence. Re-run `git status` and confirm no project file changed.

**Phase 7 — Report in the chat, then stop.** Tables only for results; short prose for caveats. Wait for the user's approval before changing any project file.

## 5. Required tables (in the chat, not only in files)

1. Environment (Phase 0).
2. Fact verification F1 to F10 (status, evidence).
3. Top 15 cost centres (stage or node, wall s, CPU s, alloc MB, GC s, % of rebuild, MEASURED/ESTIMATED).
4. Hypotheses H1 to H7 from the prompt (confirmed / rejected / unclear, evidence).
5. Option A changes (change, time before/after, alloc before/after, bit-exact yes/no, sample difference if no, risk).
6. Option B kernels (kernel, C# ms, C++ ms, speedup, parity pass/fail, first mismatch, remaining risk).
7. Whole 36-chunk rebuild: current vs A vs B (wall time, peak RAM, GC time, Editor responsiveness, height hash identical yes/no).
8. Cost audit A vs B (cost, removed/reduced/remains, evidence).
9. Recommendation, ranked by gain per effort, with what was NOT verified.

## 6. Stop-and-ask conditions

Stop and ask the user (do not guess) if: a requested measurement is impossible; a change alters terrain output and the user has not approved that; Unity will not compile; results contradict a fact the user stated; you are about to touch a file outside `.work/UC_perf_experiments/`; or the prompt and this file conflict.

## 7. Known unknowns (say these in the report if still true)

- Real whole-world speedup from C++ is unmeasured. A 4x gain on one thermal pass does not mean a 4x faster rebuild.
- Noise node hot spots have not been profiled.
- Android play, the full test suite, and macOS/Linux editors are unverified.
- Whether the laptop hang comes from GC pressure, thread starvation, memory pressure or the main thread is not yet known. Do not name a cause without evidence.
