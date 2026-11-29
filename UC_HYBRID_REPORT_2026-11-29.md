# Thermal erosion desktop acceptance report

Task 37 desktop thermal acceptance completed. Suite 10 recorded **MEASURED** zero failing or blocked groups. The subsequent Windows Editor default check recorded **MEASURED** four checks, zero failures and Unity exit code 0. New worlds enable the accelerator, and a serialized opt-out still selects C#. Android measurement deferred in AM-01 through AM-11. [Suite 10](Logs/UC_ISOLATED_HYBRID_SUITE_10.log) · [Default check](Logs/UC_ISOLATED_HYBRID_DEFAULT_01.log)

## Environment

| Item | Result and evidence |
| --- | --- |
| Project | **MEASURED** project pins Unity 6000.5.2f1 and URP 17.5.0, read from `ProjectSettings/ProjectVersion.txt` and `Packages/manifest.json`. |
| Host | **MEASURED** Windows build 26300 and 12 logical processors visible to the task. The registry returned the product string `Windows 10 Pro`, while prior OS reporting named Windows 11 Pro. Fresh CPU model, physical core count, installed RAM and effective Editor scripting settings are **UNVERIFIED** in this round. |
| Power | **MEASURED** HP Optimized (Modern Standby) from `powercfg.exe /getactivescheme`. The final suite records AC, the same power scheme GUID and battery saver off at the start of both rebuilds. |
| Resources | At initial inspection, **MEASURED** 1,375,281,152 bytes free RAM and 24,556,797,952 bytes free disk with both Editors open. The final suite launched with **MEASURED** 7,529,013,248 bytes free RAM and 19,708,444,672 bytes free disk. [Launch record](#fix-round-log) |
| Toolchain | **MEASURED** GCC 15.2.0, target `x86_64-w64-mingw32`. Built with `-fno-fast-math -ffp-contract=off -fstack-protector-strong`. `objdump -p` showed `HIGH_ENTROPY_VA`, `DYNAMIC_BASE`, `NX_COMPAT` and both expected exports. GCC rejected `-mguard=cf`. `Get-AuthenticodeSignature` reported `NotSigned`. |
| Git | **MEASURED** start status showed an unborn `master` with untracked project files. No Git state-change commands were run. Git's tracked diff cannot serve as a baseline in this checkout. The saved SHA-256 inventory serves that purpose. |

## Phase 2 build gate

| Check | Evidence |
| --- | --- |
| Caller-owned buffers | Source inspection found the ABI, shape, address-range, overlap and finite-input checks before the first write to scratch. The C++ pass is `noexcept`, uses local state, reads heights through a `const` pointer and makes no Unity calls. C# applies the completed delta once. Keeping the original heights read-only allows a refused native pass to fall back from the same input. [Kernel](Assets/UniverseCreator/Core/Editor/Native~/thermal_erosion.cpp:36) · [Managed pass](Assets/UniverseCreator/Core/Runtime/Math/Erosion.cs:680) |
| Build invocation | Invoked `g++.exe` on `thermal_erosion.cpp` with `-std=c++17 -O3 -Wall -Wextra -Werror -fno-fast-math -ffp-contract=off -fstack-protector-strong -shared -static -Wl,--dynamicbase,--nxcompat,--high-entropy-va`, writing a new DLL under `.work/UC_hybrid_tools/`. **MEASURED exit 0**. Scratch DLL SHA-256 `E39E125D8AAD6535300DEE8B4BB48FFB42E4530BB0C0F96DE02DE49EF4A129FC`. `objdump -p` showed both expected exports and the listed PE hardening flags. `Get-FileHash` independently matched the production source, script and DLL to the product hash table below. |
| Hardening probe | `g++.exe -mguard=cf -fsyntax-only thermal_erosion.cpp` returned **MEASURED exit 1** and `unrecognized command-line option '-mguard=cf'`. `objdump -p` showed an empty Load Configuration Directory. The successful build used the production compiler and flags. |
| Runtime acceptance | Use S1 and S2 for safety and exact Editor output. The build check compiled and inspected the binary. The ABI tests and Editor parity figures below come from earlier suite executions. |

## Phase 3 build gate

| Check | Evidence |
| --- | --- |
| Production path | The flag defaulted off during the build gates. The focused default check below covers the later Windows Editor initializer and an explicit saved opt-out. An enabled Editor rebuild captures the native session in the generation snapshot and propagates it through tile data to the thermal node. The original public thermal entry point uses C#. The graph path checks cancellation before each pass, computes the delta through the selected path and applies it once. [World](Assets/UniverseCreator/Core/Runtime/Terrain/UniverseCreatorObject.cs:1095) · [Tile view](Assets/UniverseCreator/Core/Runtime/Nodes/Base/TileData.Functions.cs:28) · [Thermal node](Assets/UniverseCreator/Core/Runtime/Nodes/Modifiers/ThermalErosionNode.cs:47) · [Thermal pass](Assets/UniverseCreator/Core/Runtime/Math/Erosion.cs:628) |
| Admission and release | The Windows Editor bridge validates the ABI and compares a known-input delta with C#. It records the first failure for the session, then refuses further native work. A lock coordinates in-flight passes with release on reload, quit and Play entry. These are source findings. Runtime acceptance is S3. [Bridge](Assets/UniverseCreator/Core/Runtime/Math/ThermalErosionNative.cs:32) · [Inspector](Assets/UniverseCreator/Core/Editor/Inspectors/UniverseCreatorInspector.cs:489) |
| Initial checks | The sandbox refused the CIM process query with Access denied. The previous snapshot verification returned **MEASURED exit 1**, with a hash mismatch for the validation copy's `Assets/UniverseCreator/Settings/UC_URP_Pipeline.asset`. The existing scratch project was refreshed from the live source after Unity had exited. |
| Compile | Ran `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_104123915.json -Mode Compile -Attempt 02`. The guard reported **MEASURED** 7,578,021,888 bytes of free RAM and 20,458,151,936 bytes of free disk. Unity ran its ScriptAssemblies build and returned **MEASURED exit 0**. Post-run snapshot verification matched **MEASURED** 3,324 source files and package/version pins. Digest `98E0737E622FA1F424D67BB2D1041BB34DA7F51CE5D486C1A76790FDF6816D90`. [Compile log](Logs/UC_ISOLATED_HYBRID_COMPILE_02.log:185) |

## Phase 4 packaging gate

| Check | Evidence |
| --- | --- |
| Unity plug-in contract | The pinned **MEASURED** 6000.5 manual says Unity must restart to replace native code that Unity has loaded as a plug-in. It also describes OS and CPU compatibility. The bridge instead loads a private copy by full path and releases it with the OS loader. Runtime release acceptance remains S3. [Unity manual](https://docs.unity3d.com/6000.5/Documentation/Manual/plug-in-inspector.html) · [Bridge](Assets/UniverseCreator/Core/Runtime/Math/ThermalErosionNative.cs:65) |
| Local layout | The production loader selects exactly `Native~/UCThermalEditor.dll`. Its Windows Editor guard excludes the interop code from players. The build preprocessor rejects an imported production DLL and rejects player compatibility on the retained legacy import. A separately named candidate DLL also exists in `Native~`. It is outside the loader's selected path and stays out of the delivery inventory. Actual Windows build output inspection is S6. [Build guard](Assets/UniverseCreator/Core/Editor/Diagnostics/UCThermalPlayerExclusion.cs:24) |
| Distribution | Read the Unity Asset Store submission guidelines, including third-party notice requirements. They do not establish that this folder and binary survive Asset Store export and import. Asset Store delivery and signing remain **UNVERIFIED**. The manual request sequence included sandbox proxy refusals, a redirect-only response and an unpinned folder-manual result. The pinned plug-in manual succeeded after following redirects. [Submission guidelines](https://assetstore.unity.com/publishing/submission-guidelines) |

## Phase 5 compile gate

The suite is registered as an Editor menu and batch entry. It writes one report, retains each assertion failure and continues to subsequent groups. The player build runs after asynchronous groups because Unity can reset its synchronization context during that build. The same frozen revision reviewed here built ScriptAssemblies with **MEASURED exit 0** during compile-only attempt 02. No suite was executed by that command. [Suite entry and dispatch](Assets/UniverseCreator/Core/Editor/Diagnostics/UCSelfTest.ThermalSuite.cs:17) · [Compile log](Logs/UC_ISOLATED_HYBRID_COMPILE_02.log:185)

## Facts re-verified

| Claim | Outcome | Evidence |
| --- | --- | --- |
| Thermal pass and caller | Confirmed | `ThermalErosionNode.cs:47` passes the Editor session with the existing settings and cancellation callback. The original signature remains in `Erosion.cs`. C# computes the talus using `Math.Tan` and the diagonal distance using `Math.Sqrt`, both cast to float, then derives normalized drop allowances. Its reusable delta and neighbour scratch buffers drive each pass. The managed loop visits the eight adjacent samples in a fixed order. The caller applies the delta once, checks cancellation before each pass and handles the final blur in C#. [Managed path](Assets/UniverseCreator/Core/Runtime/Math/Erosion.cs:628) |
| Native arithmetic mismatch | Confirmed for the earlier Editor admission fixture | **MEASURED** first mismatch at delta index 0 was C# `0x3D2795D3`, native `0x3D2795D4`. In a standalone Unity Mono host, forcing wider evaluation reproduced the Editor bit and gave **MEASURED** 16 differing deltas out of 247 with the old DLL. Default standalone options gave **MEASURED** zero differences with that old DLL and produced `0x3D2795D4`. The rebuilt DLL's Editor parity is recorded under S2. |
| Exact arithmetic boundary | Confirmed in the standalone reproduction | **MEASURED** first transfer scale was `0x3E28DEB0` with the product rounded first and `0x3E28DEAF` with the wider product retained through division. Corresponding transfer bits were `0x3D2795D4` and `0x3D2795D3`. The new DLL keeps that product through division and stores the scale as float. This operation order was checked against the extracted C# loop. [Kernel](Assets/UniverseCreator/Core/Editor/Native~/thermal_erosion.cpp:88) |
| Manual loading and packaging | Confirmed for the tested Windows Editor and player | The bridge calls `LoadLibraryExW` and `FreeLibrary` on a named temporary copy. S3 exercised manual release, script reload and idle Play entry. S6 exercised the plug-in importer guard and built and inspected a Windows player. Asset Store export and reimport remain **UNVERIFIED**. [Loader](Assets/UniverseCreator/Core/Runtime/Math/ThermalErosionNative.cs:65) · [Unity manual](https://docs.unity3d.com/6000.5/Documentation/Manual/plug-in-inspector.html) · [Final suite](#final-suite-evidence) |
| Previous world timings, bottleneck and speedup | Earlier timings and cause unclear | The final fixture comparison below records the latest timings. The older timings cited in the brief, the cause of the laptop hangs and run-to-run variation under stable conditions remain **UNVERIFIED**. |

## Product file hashes

Paths below are relative to `Assets/UniverseCreator/Core/`. Digests are **MEASURED** SHA-256. A dash in the before column means the file was absent from the starting inventory. The whole-tree starting manifest is `UC_hybrid_backup/assets-universecreator-before.sha256`. The earlier prototype was recorded there separately.

| File | Before | After |
| --- | --- | --- |
| Runtime/Math/Erosion.cs | 70F0687DD3A6657941A64B9F7A45A4CB55A2D0B7141F99CB345F187438941013 | DAD503F6A509D0411E07A08D9F4F247AADD3F29A5C8ABF0D221A694CE0AD929F |
| Runtime/Math/ThermalErosionNative.cs | 300BFDD5FB7B621B3EF60F256952D739296D110DA86D8082BDEF34C021B133A5 | 812D44D27898A5A63730709AB9E97F723DB991F71B6F1B71B8842A8B0EA79410 |
| Runtime/Nodes/Base/TileData.cs | 14AEB021E3EA8F40EA3AD6C2C6E485174E8CC7D63E477CA8E2FBC3DB48F97968 | F31889CD0EFC08BDB14C28E6CB416E671013AB288592AAA15091AA0759310DA9 |
| Runtime/Nodes/Base/TileData.Functions.cs | 0EB1FE5C987DBF3105ED012B1A321702A34AE5E1335CEDD332884EE74DA5 | 71E2A92113A43221FAA10D5E4FA34372CE5133894F06499398F28C483F34FE65 |
| Runtime/Nodes/Modifiers/ThermalErosionNode.cs | 166C7D0DBDD3C9737BECDE495FF7D55DAE1DCD383FB1D2FF07544F6240064E8D | CDA79153C09B221338F904E801F74827ACC3F628D71EDFA8113DDD34210BA8E9 |
| Runtime/Nodes/TextureGraph/TextureImageSampling.cs | C0629DC170A4B997904F59CAE97D1EA58DEE3C6CE2060974429193F210E146E0 | 25D03531D26B53BAD180BB5826509AA4E85B751D4422CF7ED6971CD5C0896118 |
| Runtime/Terrain/UCTerrainDormantState.cs | 182FF2565A1904FEE90E2E09E3E6F36C56339BB0230C0559DD79B5C021CD8840 | BA7E156ECF93EFE1998A30A64ECBDE68AFBC2AB7C111C48DF75A25707A0045F2 |
| Runtime/Terrain/UniverseCreatorObject.cs | 69561AD03FAFC91F4E280452F83AD412B533D61A27794E7C9F41EC78D7AAF3F7 | 62CF72D5DFDCDE855BD2298FF4E8FD0E07997A1A2F52A356D5AEBC30BF4B384D |
| Editor/Inspectors/UniverseCreatorInspector.cs | 6D74A6754E313B9C81E0100C64056A029D14D37B7181F1EE14CBA93C301B7C54 | DF17068A3584773627D9D08BD2875D030E9A149036E5DC87DEEAD2A9445F30F4 |
| Editor/Diagnostics/UCSelfTest.GuideMemory.cs | 470146C5801681A47F2CF44D3B906FDAE30E8A5389EA4CFB97D2D974427115FB | 2E6628B57A9AF9EFA3A800EF5D50E9B8EA1DD952323B020537793BD164E78DAC |
| Editor/Diagnostics/UCSelfTest.NativeThermal.cs | 82CFFC0BF702582276A7BD87543E17F280FCCAB8E3CD90513AD7AA6C623F31C4 | CE129AEB7A99B9DFD354E644D72B8AD719CFB8F05CF563E11AAB2A2B68F28A2C |
| Editor/Diagnostics/UCSelfTest.ThermalDevices.cs | — | 3ACDC21C63486D2EC79E0AA4A899FFB24F1E55B8E86E750AE8EB6CCE12FD391C |
| Editor/Diagnostics/UCSelfTest.ThermalLifecycle.cs | — | F356669A61E0094A9E0F757E95F01160CD5B424C0FBDC2733922E44BF79E0C76 |
| Editor/Diagnostics/UCSelfTest.ThermalReference.cs | — | 07D7CACEADD6CC6A3149E56752A0C4377BFF7B7C24516C4DEFAE55B4DC67657A |
| Editor/Diagnostics/UCSelfTest.ThermalSuite.cs | — | 6E7980318CAF45E6F6D86C0B7D499BAB98539BE99DDC9E1FB86FECD96F8277CB |
| Editor/Diagnostics/UCSelfTest.ThermalWorld.cs | — | **MEASURED** `801EF0FBFCA882CB1B2622A1D58EC549A94148EDAF54EF94D2F53F045FB0EACD` |
| Editor/Diagnostics/UCThermalPlayerExclusion.cs | — | 0D55DB721B9CA0375EBA164696CA5F22D1A0A2D01FB91408B5C97D327317CDCD |
| Editor/Native~/build_windows_x64.ps1 | 5D48C93C01660EA1C70326B38F77504C13EC698304BFF0D9C2D46FADE79814ED | 0F787A8E701E4A43BD76C00D076B05B505839AD4E0D2642F90A9C3AB33CFB98E |
| Editor/Native~/thermal_erosion.cpp | FD6E9C769448DE79CFF88008AC396EBEFACB401A0E2D4165AC1AD9BA8C36AD92 | EC6CA8780B7A5D7D64ECF086206442A8AC76FEE716BABEFB208AFAED4A0D6A05 |
| Editor/Native~/thermal_erosion_test.cpp | — | 0E583D65F6CD899E6E0F3913D8CE2C7F597F19284EC4314CA0A6D1BF43C39A6A |
| Editor/Native~/UCThermalEditor.dll | — | BACA5B0846CC3B238F9B1149996A080A3C22D44D721740F122645A9D2F101EF6 |
| Editor/Native~/UCThermalEditor.dll.sha256 | — | 05C0FF6A3496147A47D2BB5886F4BCBF4D47945A742D46E6E3C2D04D24DC8D33 |

## Decisions made without asking

| Choice | Options | Decision and basis | Risk or cost |
| --- | --- | --- | --- |
| Match the Editor rounding | Keep float rounding at every native intermediate, retain the movement product through division, or change C# | Retain the product for division in C++ and leave C# output unchanged. The reproduction isolated this expression. | Different Editor arithmetic can still reject the DLL. Keep admission and defaults in place. |
| Validate on limited disk | Create another Unity copy or reuse the existing copy | Reuse the existing copy after it closes. Keep standalone probes under `.work`. | The launch guard can hold a run when Unity is active or free RAM is too low. |
| Windows player failures | Change shared runtime behavior or keep editor-only inputs behind compile guards | Guard archive-only code and use player-available texture identity with the existing revision and descriptor inputs. | S6 built a Windows player. Runtime texture-cache behavior in the assembled game remains **UNVERIFIED**. |
| Whole-rebuild GC timing | Try another aggregated recorder or read raw GC markers | Read raw profiler frames incrementally. In the calibration, counts agreed with forced collections on the Editor and worker threads. | The scan adds work to both rebuilds. The final comparison reports its measured duration. |
| Default activation | Keep opt-in or set the new-world default after desktop acceptance | Set the Windows Editor default after the clean suite and run a focused settings, admission and serialized opt-out check. | The full suite ran before the initializer changed. The focused check covers that change on the new inventory. |
| Preserve render settings during the Windows test | Let URP save the configured assets or give the test build temporary copies | Keep the same render settings in temporary copies and restore graphics and quality references after the build. URP explicitly saves its prefilter data during a build. | The post-run inventory must match. |

## Questions for Mwam

| Question | Choices | Recommended choice | Action taken | If the choice changes |
| --- | --- | --- | --- | --- |
| No open decision required input during final desktop acceptance. | — | — | Continued with the recorded choices above. | — |

## Fix-round log

| Attempt | Failure or result | Action |
| --- | --- | --- |
| Unity Suite 01 | Sanitizer instrumentation unavailable, native admission failed, managed source comparison failed despite zero output differences, a concurrent Editor blocked the rebuild, and the player check could not open its scene alongside an unsaved scene. Dormant teardown and both lifecycle confirmations failed. | Corrected source comparison and player scene isolation. Added sanitizer fallback coverage. [Suite 01 Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_01.log) |
| Unity Suite 02 | Native admission still failed. The process guard rejected quoted worker arguments. Windows build returned **MEASURED** eight errors and zero bytes. Output stopped after the Android register count. The cause of that stall is **UNVERIFIED**. | Accept quoted child-worker arguments without admitting foreign processes. Run the source audit before the player build. Address `imageContentsHash` and archive-recipe player compile errors in their source owners. [Suite 02 Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_02.log) |
| Managed syntax diagnostic | First invocation lacked the Roslyn runtime configuration. Corrected invocation found **MEASURED** zero syntax errors across four edited sources under Windows Editor, generic Editor and Android player preprocessor symbols. | Use the pinned SDK runtime configuration. This was source parsing, with no Android build or device test. |
| Standalone host and JIT trace | First host run failed while initializing Console because `System.Native` was unavailable. Assembly dump later failed because Mono could not locate the expected objdump executable. The JIT's operation trace and the bit comparisons were captured. | Emit output with `msvcrt` and use the JIT trace plus an instrumented first-transfer calculation. [Witness sources](.work/UC_hybrid_tools) |
| Scratch candidate | Initial PowerShell invocation rejected the unquoted linker flag. Corrected invocation loaded the candidate. **MEASURED** zero of 247 deltas differed in wider Mono mode. **MEASURED** 16 differed in default standalone mode. | Used quoted flags and kept the runtime admission check. Expanded testing to repeated passes. |
| Production build and standalone comparison | The sandbox denied atomic `File.Replace` after native compilation. The approved repeat completed. With the resulting production binary, **MEASURED** zero height and delta bit differences across 7,112,232 sample-pass comparisons in wider standalone Mono. Native safety **MEASURED** 26 checks and zero failures with traps, guard pages and canaries. | Verified the backed-up source and binary, and moved the candidate left by the refused publication to the scratch folder. The native harness emitted a duplicate-definition warning for `NOMINMAX`. |
| Fresh Unity launch guard | A sandbox process query reported Access denied. The authorized read-only retry and final recheck showed both projects open, and free RAM was below the guard. | No fresh Editor was started. Neither active validation project nor main project contents were refreshed. |
| Suite 03, first launch request | The launcher stopped before starting Unity because Road & City Master had opened the main project. The following probe showed **MEASURED** 2.74 GiB of free RAM. | Waited for that run and its worker to exit on their own. Kept the prepared validation copy. |
| Suite 03, launch after Road & City Master exited | Unity started with **MEASURED** 7,024,119,808 bytes of free RAM, 24,512,090,112 bytes of free disk space and zero other Unity processes. The snapshot check matched **MEASURED** 3,324 source files and the package and Unity version pins. | Ran `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_093121156.json -Mode Suite -Attempt 03`. The snapshot SHA-256 is `0F3E1E3C8A54A8FCB769E73E38C3F33A2E221C9B9E0F85967A9FC91FFCE8DD87`. [Suite 03 Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_03.log) |
| Suite 03, managed rebuild measurement | The managed run completed. The working-set diagnostic returned zero bytes and garbage-collection time was unavailable. A sandboxed process ownership query returned Access denied. The authorized query identified the running Editor and both import workers as part of this suite. | Preserve the frozen run. The live diagnostic now uses the Windows working-set API and calibrates its garbage-collection recorder outside the timed rebuild. Runtime measurement with those changes remains **UNVERIFIED**. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_6042c719686c4b569dcbca63ca0d4d9a.log) |
| Suite 03, final result | **MEASURED** three failed or blocked groups. Green Coast metrics were unavailable, the Windows player test could not open an additive scene, and the lifecycle test found an unsuitable scene. Post-run source check found **MEASURED** zero changes to the frozen inventory and three deliberate live diagnostic differences at the time it ran. | Preserve the existing report and hashes. Prepare a test-owned scene in the isolated batch project. Use the Windows working-set counters and log the available GC markers and effective Editor mode. |
| Suite 04, launch guard | The sandbox process query returned Access denied before Unity started. | The approved launcher checked process ownership and launched with **MEASURED** 8,066,048,000 bytes of free RAM and 24,392,724,480 bytes of free disk. Snapshot SHA-256 `D424ADAA62D58AC6F72DAFEF0FEF3A913B3E0CD5DD15894D0C5509363DC43C77`. |
| Suite 04, Unity compile | **MEASURED** exit 1. `CS1929` at `UCSelfTest.ThermalDevices.cs:160`: the compiler requires a read-only span to resolve the prefix comparison. The syntax-only check had reported zero errors. | Use a `ReadOnlySpan<char>` receiver. Keep the S8 acceptance item open for the full rerun. [Suite 04 log](Logs/UC_ISOLATED_HYBRID_SUITE_04.log) |
| Suite 05, desktop suite | S5 failed when Unity required `SumAllSamplesInFrame` or `CollectOnlyOnCurrentThread` in the GC-marker recorder. S6 failed with `CS0619` from `TextureImageSampling.cs`, where the Windows player still uses `GetInstanceID()`. The suite report recorded loaded DLL copy removal after script reload and idle Play entry. | Retain the results as historical evidence. Both failures keep desktop acceptance open. [S5 log](Logs/UC_ISOLATED_HYBRID_SUITE_05.log#L457) · [S6 log](Logs/UC_ISOLATED_HYBRID_SUITE_05.log#L2047) · [Lifecycle report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_bea9169b72944ddeaf3e255d89a89551.log#L164) |
| Suite 06, repairs before rerun | S5 uses the supported frame-aggregation flag in the forced-collection calibration and timed rebuilds. The recorder keeps its overflow check. S6 now mixes both halves of the session-local Unity entity ID into the texture revision key. The existing dimensions, pixel format and revision remain part of the key. | Windows build and runtime acceptance are **UNVERIFIED** until the suite reruns. [S5 repair](Assets/UniverseCreator/Core/Editor/Diagnostics/UCSelfTest.ThermalWorld.cs:197) · [S6 repair](Assets/UniverseCreator/Core/Runtime/Nodes/TextureGraph/TextureImageSampling.cs:29) · [Pre-edit hashes](UC_hybrid_backup/suite-06-repairs/before.sha256) |
| Suite 06, launch precheck | Windows reported **MEASURED** 3,061,833,728 bytes of free physical RAM. The process command line identified the active Road & City Master regression and its import worker. | Wait for the other regression to exit, then refresh the existing validation copy coherently and recheck free RAM immediately before launch. No Unity process was stopped. |
| Suite 06, refreshed snapshot and launch | The snapshot covers **MEASURED** 3,324 files and has SHA-256 `1FD6CA60458CAD08A1337B7EC9A14FD58728913C1B1E00DF06AE5ABC06B6457A`. The first launch request returned `Get-CimInstance: Access denied` before starting Unity. The approved launcher found **MEASURED** 8,753,065,984 bytes of free RAM, 20,172,038,144 bytes of free disk and zero other Unity processes, then started the suite. | Reused the existing validation copy after RCM exited. `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_110214596.json -Mode Suite -Attempt 06`. [Suite 06 log](Logs/UC_ISOLATED_HYBRID_SUITE_06.log) |
| Suite 06, managed timing overlap | After the timed managed rebuild began, the process query found a second Unity Editor in the live workspace running `RoadCityMaster.RaoLibraryGate.RunBatch`, plus its import worker. | Let the UC suite finish and retain its parity evidence. The timing run does not meet the agreed condition that other heavy workloads stay closed. [UC suite](Logs/UC_ISOLATED_HYBRID_SUITE_06.log) · [Concurrent RCM run](Logs/T08_Topic_20261129_080619_033.log) |
| Suite 06, final result | **MEASURED** Unity exit 1, with one blocked group. S5 exceeded GC recorder capacity in both rebuilds. It produced **MEASURED** 36 matching height hashes and 36 matches against the earlier managed reference. S6 built and inspected the Windows player. Both deferred S3 lifecycle checks succeeded. | Retain the parity, player and lifecycle evidence for the run. The GC timing and exclusive benchmark gates are open. [Consolidated report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_8cb63e1b34fb41eb85162b1c2cf52698.log) |
| Suite 06, post-run inventory | **MEASURED** verifier exit 1. The copied `Assets/UniverseCreator/Settings/UC_URP_Pipeline.asset` was the only asset-content mismatch in the follow-up per-file hash comparison. The frozen SHA-256 was `2BFEF5B31BA2414059609E6E66D9A355F8331B13DEB2A998FD21A760DE545407`; the changed copy was `B517180638E07844194EDC8C23495476CF0CDF9906F98C1E958870F4FBD7117E`. The diff showed changes to shader prefilter settings. | The installed URP `ShaderBuildPreprocessor.cs` calls `UpdateShaderKeywordPrefiltering` and `AssetDatabase.SaveAssetIfDirty` for configured pipeline assets. Preserve the mismatch and rerun with test-owned copies. [Build log](Logs/UC_ISOLATED_HYBRID_SUITE_06.log#L1981) |
| Suite 07, diagnostics repairs | The S5 diagnostic drains a bounded recorder during measurement, calibrates across consecutive drains, and checks for other Unity processes at its sampling cadence. S6 builds against temporary render-pipeline assets. | These changes are confined to the Editor diagnostic. [Source](Assets/UniverseCreator/Core/Editor/Diagnostics/UCSelfTest.ThermalWorld.cs) · [Pre-edit hash](UC_hybrid_backup/suite-07-recorder/before.sha256) |
| Suite 07, refreshed snapshot and launch | The existing validation copy was refreshed. Snapshot SHA-256 `38A9E4D073B82FECD0BB12EF5CCDFAA20821DD882779B6DA16CCF6C4CAEE1AB7` covers **MEASURED** 3,324 files. The sandbox query returned `Get-CimInstance: Access denied`. The approved repeat launched with **MEASURED** 9,658,822,656 bytes of free RAM, 19,881,955,328 bytes of free disk and zero other Unity processes. | `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_114942416.json -Mode Suite -Attempt 07`. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_07.log) |
| Suite 07, result and frozen inventory | The run reported **MEASURED** exit 0, zero failed or blocked groups and 36 of 36 matching Green Coast hashes. The managed GC counter returned the invalid raw total **MEASURED** −9,223,372,033,709.780 ms, which escaped the old check. The cause of the invalid sample is **UNVERIFIED**. The post-run verifier returned **MEASURED** exit 0, with 3,324 matching files and unchanged package and Editor pins. | Keep the parity, Windows build and lifecycle evidence. The managed GC duration remains **UNVERIFIED**. [Consolidated report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_4a3aa567671140b89efb99e69e3b90f5.log) |
| Suite 08, GC diagnostic | The recorder tracks occupied and empty frames, rejects invalid or overflowing occupied samples with raw counts and values, and calibrates the drain after stopping the recorder. | The change is limited to the Editor diagnostic. [Source](Assets/UniverseCreator/Core/Editor/Diagnostics/UCSelfTest.ThermalWorld.cs:210) · [Backup hash](UC_hybrid_backup/suite-08-gc-validity/before.sha256) |
| Suite 08, frozen launch | The sandbox process query returned `Get-CimInstance: Access denied`. The approved launch found **MEASURED** 9,440,870,400 bytes of free RAM, 19,832,037,376 bytes of free disk and zero other Unity processes. The reused project froze against SHA-256 `897E25D1632BBE523EDD890AA0C241D5492622D18B365B2310865A0DB6A6B7B5`. Unity reported successful recorder calibration before Green Coast generation. | The full suite and inventory verification remain open. [Snapshot](.work/UC_T06_clean_snapshot_20261129_123022296.json) · [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_08.log#L494) |
| Suite 08, result | **MEASURED** one blocked group, 36 matching height hashes and 36 matches against the earlier reference. The C# collector returned an occupied sample of `long.MinValue` with count one. The hybrid collector reported **MEASURED** 3,343.836 ms. S6 built and inspected the Windows player. | Preserve the invalid sample as a failure to measure C# collection time. The reason Unity returned the sentinel is **UNVERIFIED**. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_efa28d344ac64334a92f87f57c7699e2.log) |
| Suite 09, repairs and build | Keep a bounded full-rebuild recorder and read it after stopping, so in-flight calls can finish without a mid-run recorder reset. The build script now publishes a SHA-256 companion file. The Editor refuses to load the DLL when that file is missing or the bytes differ. | The DLL build returned **MEASURED** exit 0 and `Get-FileHash` matched the companion. The two ABI exports and Windows hardening flags appeared in `objdump -p`. The suite tests loaded, missing and changed DLLs against the C# fallback. [Build and hashes](CHANGES_UC_HYBRID_2026-11-29.md) |
| Suite 09, frozen launch | The sandbox process query returned `Get-CimInstance: Access denied`. The approved attempt launched with **MEASURED** 8,925,896,704 bytes of free RAM, 19,771,043,840 bytes of free disk and zero other Unity processes. The existing copy was refreshed with a **MEASURED** 3,325-file snapshot. | `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_131932522.json -Mode Suite -Attempt 09`. Snapshot SHA-256 `09DEC43BC1F89FE5ACAE159F9A60D66B4D3AF389DA50926887421C7D014D8E24`. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log) |
| Suite 09, checksum acceptance | The project DLL and frozen copy both returned the expected **MEASURED SHA-256** `BACA5B0846CC3B238F9B1149996A080A3C22D44D721740F122645A9D2F101EF6`. Unity rejected a missing digest and a modified DLL and recorded **MEASURED** zero differing height samples out of 627 in each fallback case. | `Get-FileHash -Algorithm SHA256` on both DLLs compared to their companion files. `Get-AuthenticodeSignature` reported `NotSigned` for the project DLL. The checksum checks file integrity. Publisher authentication and other Editor environments remain open. [Fallback output](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L479) |
| Suite 09, desktop result | **MEASURED** Unity exit 1 with one blocked group. Both rebuilds finished with **MEASURED** 36 of 36 matching settled height hashes. Managed GC timing failed on occupied frame 185,632 with count one and `long.MinValue` after the recorder stopped. The lifecycle and Windows exclusion checks completed. | The no-reset capture did not resolve the invalid sample. `run_UC_T06_clean_gate_20261117.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_131932522.json -VerifyOnly` returned **MEASURED** exit 0 and 3,325 unchanged files. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L1413) · [Consolidated report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_157efd4dc24342048392e81bfa48a447.log) |
| GC calibration 01 | The sandbox guard returned `Get-CimInstance: Access denied` before launch. The approved launch recorded **MEASURED** 8.21 GiB free RAM and zero other Unity processes. The calibration tried to record individual `GC.Collect` durations across threads without aggregating them. | **MEASURED** Unity exit 1. `ProfilerRecorder` returned `NotSupportedException` and requires frame aggregation or `CollectOnlyOnCurrentThread` for markers. The unsupported configuration was removed. The next calibration reads `GC.Collect` directly from raw profiler frames. [Calibration log](Logs/UC_ISOLATED_HYBRID_GC_CALIBRATION_01.log) |
| GC calibration 02 | The approved launch recorded **MEASURED** 7.21 GiB free RAM and zero other Unity processes. The raw profiler returned **MEASURED** one `GC.Collect` marker per forced collection, 266,086,704 ns on the main thread and 180,624,192 ns on a thread-pool worker. Unity reported **MEASURED** exit 0. | The log records `Missing Profiler.EndSample` during shutdown. The inventory check matched **MEASURED** 3,325 source files and pinned settings. [Calibration log](Logs/UC_ISOLATED_HYBRID_GC_CALIBRATION_02.log) |
| GC calibration 03 | The sandbox process query returned `Get-CimInstance: Access denied`. The approved launch recorded **MEASURED** 7.01 GiB free RAM and zero other Unity processes. The integrated collector captured **MEASURED** 183,090,592 ns on the main thread and 175,070,208 ns on a worker. Each forced collection matched one marker and one Mono collection. | **MEASURED** Unity exit 0. The transcript tail contains no `Missing Profiler.EndSample` warning. `-VerifyOnly` returned **MEASURED** exit 0 and matched 3,325 files and package/version pins, snapshot SHA-256 `0419E69A5B4E1CEF9570F1D1AD221E3399BC74010A03084762692391B1E867FA`. [Calibration log](Logs/UC_ISOLATED_HYBRID_GC_CALIBRATION_03.log) |
| Suite 10, frozen launch | The sandbox process query returned `Get-CimInstance: Access denied`. The approved launch started at **MEASURED** 7,529,013,248 bytes of free RAM, 19,708,444,672 bytes of free disk and zero other Unity processes. | `Invoke-ThermalGate.ps1 -Snapshot .work/UC_T06_clean_snapshot_20261129_152542948.json -Mode Suite -Attempt 10`. Uses the same source digest as calibration 03. The suite entered the managed Green Coast run on AC power. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_10.log) |
| Suite 10, result and default check | The final suite report recorded **MEASURED** zero failing or blocked groups. The focused default check first hit sandbox Access denied, then the approved launch completed with **MEASURED** four checks, zero failures and Unity exit 0. | Both post-run inventories matched their respective frozen source. [Suite and default evidence](#final-suite-evidence) |

## Final suite evidence

| Acceptance run | Outcome |
| --- | --- |
| Suite 10 | The consolidated report recorded **MEASURED** zero bad groups. Post-run inventory verification matched **MEASURED** 3,325 files and package/version pins, digest `0419E69A5B4E1CEF9570F1D1AD221E3399BC74010A03084762692391B1E867FA`. Unity's OS exit code is **UNVERIFIED** for this attempt. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_3cd4b31f910843d9b9ca948928958c09.log) |
| Default-setting check | The sandbox hardware query returned Access denied. The approved launch recorded **MEASURED** 6.83 GiB free RAM. `RunThermalDefaultBatch` completed with **MEASURED** four checks, zero failures and Unity exit code 0. Post-run verification matched **MEASURED** 3,325 files and pins, digest `4F5285E389AD1CB852C599752A24C5F46F20F1BA87E12068574073E9D24112D5`. [Log](Logs/UC_ISOLATED_HYBRID_DEFAULT_01.log) |

| Check | Status | Suite 10 evidence |
| --- | --- | --- |
| S1 native safety | Pass with available instrumentation | **MEASURED** two assertions plus 26 native checks, zero failures. The combined sanitizer link failed. The replacement harness used undefined-behavior traps, guard pages and canaries. |
| S2 Editor parity | Pass | **MEASURED** 10 assertions, zero failures, and zero differing bits across the 263,169 full relief samples. Median pass timings were **MEASURED** 22.2622 ms in C# and 5.4599 ms in C++, with eight timings per path. |
| S3 fallback and lifecycle | Pass | **MEASURED** 28 assertions, zero failures. Manual unload and loaded-copy removal after script reload and idle Play entry were exercised. |
| S4 disabled path | Pass | **MEASURED** three assertions and zero failures. Managed-source diff was empty and zero of 263,169 output samples changed. |
| S5 world parity and timing | Pass | **MEASURED** 489 assertions, zero failures, all 36 chunk hashes matching, and valid GC marker durations for both modes. |
| S6 player exclusion | Pass for Windows | **MEASURED** four assertions and zero failures. Windows build reported zero errors and 101,111,007 bytes. The thermal DLL was absent across 346 inspected entries. Android measurement deferred in AM-01. |
| S7 existing regressions | Pass | **MEASURED** 233 assertions, zero failures across the existing terrain, erosion, streaming and memory checks. |
| S8 device audit and register | Pass | **MEASURED** 39 assertions, zero failures, 1,686 scanned files, ten existing candidate lines, 11 deferred entries and zero device result rows. |

## Earlier suite evidence

| Check | Status | Evidence and gap |
| --- | --- | --- |
| S1 native safety | Pass with the available instrumented harness | Suite 09 recorded **MEASURED** two assertions and 26 native checks, all with zero failures. The combined ASan/UBSan build could not link its runtimes. The available harness used undefined-behavior traps, guard pages and canaries. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L378) |
| S2 Editor parity | Pass on the fixtures | **MEASURED** ten assertions with zero failures. The 513 × 513 relief fixture showed zero differing height or delta bits in 2,368,521 comparisons each and zero differences in 263,169 full-chunk samples. The relief pass median was **MEASURED** 24.0897 ms in C# and 6.1533 ms in C++ over eight timings per path. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L467) |
| S3 fallback and lifecycle | Pass | **MEASURED** 28 fallback and manual-unload assertions with zero failures. The loaded copy was removed after script recompilation and assembly reload and after idle Play entry. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_157efd4dc24342048392e81bfa48a447.log#L172) |
| S4 disabled path | Pass | **MEASURED** three assertions and zero failures, an empty managed-source diff against the backup and zero differences across 263,169 output samples. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L502) |
| S5 Green Coast | Blocked on C# collection time | **MEASURED** 488 assertions and zero assertion failures, with all 36 settled height hashes matching. Unity returned one invalid occupied sample in the C# run. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L1413) |
| S6 player exclusion | Pass for Windows | **MEASURED** four assertions and zero failures. The build reported zero errors and 101,111,011 bytes. The suite inspected 347 output and build-report file entries and found no thermal DLL. Android measurement deferred in AM-01. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_157efd4dc24342048392e81bfa48a447.log#L164) |
| S7 regressions | Pass | **MEASURED** 233 assertions and zero failures in the terrain, erosion, memory and streaming checks. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L1960) |
| S8 source audit and Android register | Pass | **MEASURED** 39 assertions, zero failures, 1,684 source and settings files, ten existing candidate lines, 11 deferred entries and zero device result rows. [Editor log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L1974) |

## Green Coast reference versus hybrid

Suite 10 recorded **MEASURED** one rebuild per mode with the same AC power profile. The wall-time saving is **ESTIMATED** 206.183 s (16.25%), calculated from the two measured times. The longest Editor update gap and sampled peak RAM increased. The profiler scan contributes to wall time. Run-to-run variation is **UNVERIFIED**. [Reference hashes and fixture settings](.work/UC_validation_project_T06_CLEAN_20261129_082215737/UC_hybrid_ref/reference_hashes_UC_ThermalSuite_3cd4b31f910843d9b9ca948928958c09.txt)

| Metric | Reference C# | Hybrid |
| --- | --- | --- |
| Wall time | **MEASURED** 1,269.119 s | **MEASURED** 1,062.936 s |
| Longest Editor update gap | **MEASURED** 938.756 ms | **MEASURED** 987.125 ms |
| Sampled peak working set | **MEASURED** 3,686,014,976 bytes | **MEASURED** 3,725,152,256 bytes |
| Summed GC marker duration | **MEASURED** 3,635.147 ms | **MEASURED** 3,567.051 ms |
| Profiler scan time | **MEASURED** 85,031.581 ms | **MEASURED** 70,162.261 ms |
| Settled heights and native passes | **MEASURED** 36 reference hashes and zero native passes | **MEASURED** 36 of 36 hashes matched both references, with 6,440 accepted native passes |

### Earlier rebuilds

Suite 09 measured one completed run per mode under the same recorded AC power settings. The hybrid finished **MEASURED** 139.831 s sooner, a 12.5% reduction calculated from the two wall times. The longest update gap and peak working set were slightly higher in this pair. Run-to-run variation is **UNVERIFIED**. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_157efd4dc24342048392e81bfa48a447.log#L113)

| Metric | Reference C# | Hybrid |
| --- | --- | --- |
| Wall-clock time | **MEASURED** 1,115.529 s | **MEASURED** 975.698 s |
| Longest main-thread update gap | **MEASURED** 826.516 ms | **MEASURED** 840.049 ms |
| Sampled peak working set | **MEASURED** 2,379,296,768 bytes | **MEASURED** 2,380,615,680 bytes |
| Garbage-collection time | **UNVERIFIED** after one invalid occupied sample | **MEASURED** 3,374.188 ms |
| Per-chunk height hash and native pass count | **MEASURED** 36 reference hashes and zero accepted native passes | **MEASURED** 36 of 36 matched and 6,424 accepted native passes |

Suite 03 reported AC power and the same active power scheme immediately before both rebuilds. The fixture export records **MEASURED** seed 12,345, a 6 × 6 grid, 513 height samples per side, 512 drainage cells and concurrency of one. There was **MEASURED** one completed rebuild per mode, so variation across runs is **UNVERIFIED**. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_6042c719686c4b569dcbca63ca0d4d9a.log)

| Metric | Reference C# | Hybrid |
| --- | --- | --- |
| Wall-clock time | **MEASURED** 1,187.008 s | **MEASURED** 992.569 s |
| Longest main-thread gap | **MEASURED** 819.931 ms | **MEASURED** 1,091.120 ms |
| Peak working set | UNVERIFIED | UNVERIFIED |
| Garbage collection time | UNVERIFIED | UNVERIFIED |
| Per-chunk height hash and native pass count | **MEASURED** 36 reference hashes and zero accepted native passes | **MEASURED** 36 of 36 matched and 6,440 accepted native passes |

Suite 06 reported the following observed metrics. A concurrent RCM Editor overlapped the managed timing. The GC recorder exceeded capacity for both modes. [Suite report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_8cb63e1b34fb41eb85162b1c2cf52698.log#L114)

| Metric | Reference C# | Hybrid |
| --- | --- | --- |
| Wall-clock time | **MEASURED** 1,263.134 s | **MEASURED** 1,076.219 s |
| Longest main-thread update gap | **MEASURED** 1,283.748 ms | **MEASURED** 1,518.052 ms |
| Sampled peak working set | **MEASURED** 2,281,021,440 bytes | **MEASURED** 2,284,027,904 bytes |
| Garbage collection time | **UNVERIFIED** | **UNVERIFIED** |
| Per-chunk height hash and native pass count | **MEASURED** 36 reference hashes and zero accepted native passes | **MEASURED** 36 of 36 matched and 6,440 accepted native passes |

Suite 07 logged the same active AC scheme at the start of both rebuilds. The results cover **MEASURED** one rebuild per mode. Run-to-run variance and a valid managed GC duration remain **UNVERIFIED**. [Consolidated report](.work/UC_validation_project_T06_CLEAN_20261129_082215737/Logs/UC_ThermalSuite_4a3aa567671140b89efb99e69e3b90f5.log)

| Metric | Reference C# | Hybrid |
| --- | --- | --- |
| Wall-clock time | **MEASURED** 1,159.663 s | **MEASURED** 951.971 s |
| Longest main-thread update gap | **MEASURED** 841.020 ms | **MEASURED** 814.210 ms |
| Sampled peak working set | **MEASURED** 2,281,410,560 bytes | **MEASURED** 2,258,485,248 bytes |
| Garbage collection time | **UNVERIFIED** after invalid raw counter total | **MEASURED** 3,130.503 ms |
| Per-chunk height hash and native pass count | **MEASURED** 36 reference hashes and zero accepted native passes | **MEASURED** 36 of 36 matched and 6,440 accepted native passes |

## Player exclusion

| Path | Evidence | Remaining check |
| --- | --- | --- |
| Unity import | The `Native~` suffix keeps the production DLL out of automatic import. S6 exercised the guard and reported the retained legacy importer as Editor enabled, Any Platform disabled and Windows player disabled. [Guard](Assets/UniverseCreator/Core/Editor/Diagnostics/UCThermalPlayerExclusion.cs:25) · [Final suite](Logs/UC_ISOLATED_HYBRID_SUITE_10.log) | Asset Store export and reimport remain **UNVERIFIED**. |
| Windows | Suite 10 reported **MEASURED** zero Windows build errors and excluded the current and legacy thermal DLL names from **MEASURED** 346 output and build-report entries. The post-run frozen inventory matched. [Final suite](Logs/UC_ISOLATED_HYBRID_SUITE_10.log) | Other Windows installations remain **UNVERIFIED**. The published test DLL is unsigned. |
| Android | Deferred per the partner brief. | AM-01 covers build output and runtime evidence. |

## Blockers and remaining costs

| Blocker or cost | Status and next step |
| --- | --- |
| C# garbage-collection timing | Suite 10 captured valid marker durations for both rebuilds. This is summed marker time across measured Editor threads. Profiler scan cost is recorded separately above. [Collector](Assets/UniverseCreator/Core/Editor/Diagnostics/UCSelfTest.ThermalWorld.cs) |
| Earlier Unity launch refusal | The live project and validation copy were previously open and free RAM was below the launch floor. Both exited before Suite 03 started. See the fix-round log for subsequent attempts. |
| Native crash and floating-point drift | Remain possible. An in-process native crash can terminate the Editor. The version and admission checks cover ordinary refusal, with fallback per pass. A clean standalone test does not establish Editor behavior. |
| Two kernels and tooling | Remain. Rebuilds need the pinned Windows toolchain or another toolchain with its own successful parity and safety evidence. Verify signing and Asset Store packaging before any distribution. |
| macOS and Linux | Native acceleration **UNVERIFIED** and outside this Windows implementation. The build guards leave the managed path on other Editor platforms. |
| Scene, PDF and Topic 9 | Both guide PDFs were refreshed and inspected. Authored host Game and Scene view checks stay open for progressive wireframes, seams, water and lighting. The owner authorized publishing the tested implementation and then resuming UC-T09-04. [Task 37 checklist](CHANGES_UC_TERRAIN_STREAMING_2026-11-26.md#acceptance-checklist) · [Delivered guides](CHANGES_UC_TERRAIN_STREAMING_2026-11-26.md#guide-delivery) |
| Optional allocation-free torrents | Remains unapplied. Required Task 37 acceptance and guide work take priority. |

## Observations for the phone target

| File and location | Evidence and follow-up |
| --- | --- |
| `CityStreamingConfig.cs:102`, `RoadFrameBudgetCapture.cs:15`, `CityStreamingLoaderEditor.cs:55` | RCM device-name candidates are a comment, a documentation comment and Inspector help. The lines describe an acceptance device. Review with the RCM owner when maintaining the shared register. |
| `UCSelfTest.FramePerformance.Play.cs:56,59,73,77,78`, `UCSelfTest.Geometry.cs:2544` | The numeric candidates are Editor fixtures for frame ownership and geometry diagnostics. Keep them distinct from production device configuration. |
| `ScatterNodeBase.cs:743` | The predicate checks the supplied processor count against the ability to use more than one processor. The matched line does not tie it to a device model. |

## Shared Android register

Each entry is in [ANDROID_MEASUREMENT.md](ANDROID_MEASUREMENT.md:15), with status **NOT DONE - waiting for game build** and an empty result cell. The device results table has no rows. The earlier authorized read-only model check is recorded separately in the register. No Android game, build, timing, memory, heat, battery or frame-rate measurement was performed for this report.

| ID | Entry |
| --- | --- |
| AM-01 | Editor accelerator exclusion |
| AM-02 | Device identity and capability reporting |
| AM-03 | Terrain detail preservation |
| AM-04 | Frame time and quality tiers |
| AM-05 | Memory and streaming |
| AM-06 | World loading and stream-in |
| AM-07 | Heat and battery |
| AM-08 | Road appearance and night lighting |
| AM-09 | Android packaging and shader paths |
| AM-10 | Download and on-disk world size |
| AM-11 | Terrain, lakes and lighting at the chosen tier |

## Claims ledger

| Claim group | Evidence used | Limit |
| --- | --- | --- |
| Starting configuration and hardware | Project version and manifest, `Get-ItemProperty`, `powercfg /getactivescheme`, `DriveInfo`, authorized `Win32_Process` and `Win32_OperatingSystem` checks | The final suite ran both modes under the same recorded AC profile. |
| Native arithmetic and safety diagnostics | `first_transfer.exe`, `ThermalMonoHost.exe` using the shipped Unity Mono library with `--optimize=-float32`, `RepeatWitness.exe`, native harness exit and `objdump -p` | Standalone diagnostics cover the investigated arithmetic and ABI. Suite 03 adds focused Editor parity. Crash frequency remains UNVERIFIED. |
| Editor and player history | [Suite 01](Logs/UC_ISOLATED_HYBRID_SUITE_01.log) and [Suite 02](Logs/UC_ISOLATED_HYBRID_SUITE_02.log), with per-check reports under the reused validation copy's `Logs` | Prior source revisions. Suite 02 did not reach its final report marker. |
| Current checksum, rebuild, default and Windows player | [Suite 10](Logs/UC_ISOLATED_HYBRID_SUITE_10.log), [default gate](Logs/UC_ISOLATED_HYBRID_DEFAULT_01.log), independent `Get-FileHash` and `Get-AuthenticodeSignature` results, and post-run inventory checks | The DLL is unsigned. Distribution on other installations remains **UNVERIFIED**. |
| File changes, storage and rollback | `Get-FileHash`, frozen start manifest, remediation backups, loader path in source and `.gitignore` | Scratch files and a separate validation project serve desktop verification. Size of the full `.work` directory was not measured here. |
| Phone | [Shared register](ANDROID_MEASUREMENT.md) and earlier suite register checks | No Android game evidence. |

## Git status at documentation close

`git status --short --branch` returned the same output at the start and end of the resumed Phase 7 documentation work. `git rev-parse --verify HEAD` returned `fatal: Needed a single revision`. `git remote` printed no names. The original integration-start record establishes the branch state. A matching verbatim listing across the entire integration is **UNVERIFIED**. The following **MEASURED** listing applies to both checks in this documentation interval. Git cannot show content changes inside these untracked paths. The product file hashes record those changes.

```text
## No commits yet on master
?? .claude/
?? .gitignore
?? .vscode/
?? AGENTS.md
?? ANDROID_MEASUREMENT.md
?? Assets/
?? BUG.md
?? CHANGES_T06.md
?? CHANGES_T07.md
?? CHANGES_T08.md
?? CHANGES_T09.md
?? CHANGES_UC_BIOME_CELESTIAL_2026-11-24.md
?? CHANGES_UC_CONTENT_REPAIR_2026-11-19.md
?? CHANGES_UC_HYBRID_2026-11-29.md
?? CHANGES_UC_T05.md
?? CHANGES_UC_T06.md
?? CHANGES_UC_T08.md
?? CHANGES_UC_T09_01_03.md
?? CHANGES_UC_TERRAIN_STREAMING_2026-11-26.md
?? HYDROLOGY_OVERHAUL_FIX.md
?? Module1_Implementation_Prompt.md
?? Packages/
?? ProjectSettings/
?? RCM_B27_OpenQuestions_Tasks.md
?? RCM_ROAD_TERRAIN_OVERHAUL_FIX.md
?? "RCM_UPGRADE_PLAN (1).md"
?? RIVER_AND_TERRAIN_DIAGNOSIS.md
?? RIVER_PLACEMENT_AND_NATURALISATION_FIX.md
?? RIVER_REBUILD_UNREAL.md
?? RoadCityMaster/
?? RoadCityMaster_Docs/
?? RoadCityMaster_Fix_Prompt_Handoff_20261107.md
?? SUBSYSTEM_WIRING_FIX.md
?? System_Audit_and_Fixes.md
?? TERRAIN_FACETING_AUDIT.md
?? TEXTURE_GRAPH_OVERHAUL_FIX.md
?? UC_CONTENT_DISTRIBUTION_2026-11-18.md
?? UC_FULL_SYSTEM_AUDIT_2026-11-14.md
?? UC_HYBRID_REPORT_2026-11-29.md
?? UC_PERF_PLAN.md
?? UC_PLUGIN_ARCHITECTURE.md
?? UC_SYSTEM_OVERHAUL_PLAN.md
?? UC_T04_RIVER_WATER_AUDIT_2026-11-16.md
?? UC_T04_WATER_ENGINE_RESEARCH_2026-11-16.md
?? UC_T07_TEXTURE_CAPABILITY_MATRIX_2026-11-17.md
?? UC_T08_15_RIVER_COAST_LAKE_REPAIR_2026-11-19.md
?? UC_T08_ENVIRONMENT_OWNERS_2026-11-18.md
?? UC_T08_LIGHTING_SOURCE_REGISTER_2026-11-19.md
?? UC_T09_SUBENGINE_PERFORMANCE_2026-11-20.md
?? UC_hybrid_backup/
?? UniverseCreator_All_Scripts.zip
?? UniverseCreator_CapabilityPort_DesignNote.md
?? UniverseCreator_Corrections_TaskList.md
?? Universe_Creator_Code_Audit.md
?? debug.log
?? docs/
?? image.png
```
