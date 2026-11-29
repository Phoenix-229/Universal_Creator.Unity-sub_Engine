# Universe Creator thermal erosion accelerator

Task 37 desktop thermal acceptance completed. Suite 10 reported **MEASURED** zero failing or blocked groups. New Windows Editor worlds enable the accelerator. The focused Unity check recorded **MEASURED** four checks with zero failures, including restoration of a serialized opt-out. The original C# pass is the portable path and automatic fallback. Android measurement deferred in the shared register. [Suite 10](Logs/UC_ISOLATED_HYBRID_SUITE_10.log) · [Default check](Logs/UC_ISOLATED_HYBRID_DEFAULT_01.log)

## Using and rebuilding the accelerator

Open the Universe Creator world Inspector and leave **Native Thermal Erosion** unchecked to use C#. The adjacent status shows whether the native path is active or explains the fallback. The Windows Editor bridge reads `Assets/UniverseCreator/Core/Editor/Native~/UCThermalEditor.dll`, copies it to the project’s temporary folder and loads that copy by full path. The source directory is outside Unity's automatic plugin import. The bridge does not read `.work`. That folder contains the test launcher, diagnostics and isolated validation project.

From the project root, run `& 'Assets/UniverseCreator/Core/Editor/Native~/build_windows_x64.ps1'` with an x64 Windows MinGW-w64 compiler. The script prints its flags and compiler version, builds the DLL and writes its companion `UCThermalEditor.dll.sha256`. Keep both files together under `Native~`. Before loading the DLL, the bridge checks that its bytes match the published SHA-256 digest. A missing or mismatched digest triggers the C# fallback. The digest checks file integrity. Publisher identity requires a separate digital signature. The Windows x64 restriction and the Editor compatibility checks still apply. [Source and build script](Assets/UniverseCreator/Core/Editor/Native~/build_windows_x64.ps1) · [Loader](Assets/UniverseCreator/Core/Runtime/Math/ThermalErosionNative.cs:127)

Independent `Get-FileHash -Algorithm SHA256` checks matched the published digest below in the project and the frozen validation copy. Unity's checksum tests reported **MEASURED** zero changed height samples out of 627 in each fallback case. Windows `Get-AuthenticodeSignature` returned `NotSigned` for the current DLL. [Unity checksum checks](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L479)

## Rollback

Uncheck **Native Thermal Erosion** for immediate managed execution on subsequent generation requests. For source rollback, use the path-preserved originals and corresponding SHA-256 manifest in `UC_hybrid_backup/`. The pre-rounding source and binary are together in `UC_hybrid_backup/suite-03-rounding/`. Restore them as a pair if rolling back only the native rounding repair. Keep the backup and diagnostics until desktop acceptance is resolved.

## Change inventory and acceptance

Suite 09 matched **MEASURED** 36 of 36 settled chunk hashes, exercised **MEASURED** 6,424 native passes and built a Windows player that excluded the thermal DLL. The hybrid completed in **MEASURED** 975.698 s versus 1,115.529 s for C#, with one run per mode. Unity returned an invalid occupied sample for C# garbage-collection timing despite the bounded full-run capture. The suite recorded **MEASURED** one blocked group and exit code 1. The toggle remained off through this attempt. [Suite log](Logs/UC_ISOLATED_HYBRID_SUITE_09.log#L1413) · [Hybrid report](UC_HYBRID_REPORT_2026-11-29.md) · [Task 37 checklist](CHANGES_UC_TERRAIN_STREAMING_2026-11-26.md) · [Shared Android register](ANDROID_MEASUREMENT.md)

Suite 10 captured **MEASURED** 3,635.147 ms of summed garbage-collection marker duration for C# and 3,567.051 ms for hybrid. The **MEASURED** wall times were 1,269.119 s and 1,062.936 s, respectively. All **MEASURED** 36 settled height hashes matched. The post-run inventory matched the frozen source. [Full comparison and file inventory](UC_HYBRID_REPORT_2026-11-29.md)

| File | MEASURED SHA-256 before | MEASURED SHA-256 after |
| --- | --- | --- |
| `UCSelfTest.ThermalWorld.cs` | `FF53DED97567CCFD625E49213F7E280B414C4CBAD99FB44A056BBF67510D6EF4` | `5640C9A34DB42FA707E76729D2E80B849BD2D1822F2A43E2C959C2D3F1ED0526` |
| `UCSelfTest.ThermalWorld.cs` integrated raw GC repair | `0567942A3FA7E06BB8F1D8BD74615F1ED1C4EBD5B6D27FB87C23C00AD8133D8A` | `801EF0FBFCA882CB1B2622A1D58EC549A94148EDAF54EF94D2F53F045FB0EACD` |
| `UCSelfTest.ThermalSuite.cs` | `CB02F090C68B0AD4D9BD1C2C8CB2CE3D462B8223C23AA0A12257BF4C3A682F63` | `6E7980318CAF45E6F6D86C0B7D499BAB98539BE99DDC9E1FB86FECD96F8277CB` |
| `UniverseCreatorObject.cs` default setting | `F1BE295449ED041DD523BC0F64CC05D44692F092FB8036DAEF89A5729CB330D7` | `62CF72D5DFDCDE855BD2298FF4E8FD0E07997A1A2F52A356D5AEBC30BF4B384D` |
| `ThermalErosionNative.cs` | `64C5377E595027E4303DC409837A68D5DAB2E2C04E8D99132D0011DC03AD3CAB` | `812D44D27898A5A63730709AB9E97F723DB991F71B6F1B71B8842A8B0EA79410` |
| `build_windows_x64.ps1` | `67CA941DD12153908D8B8A3C7F8B7B09FF91448340F38D23650FF68502E8E8B3` | `0F787A8E701E4A43BD76C00D076B05B505839AD4E0D2642F90A9C3AB33CFB98E` |
| `UCThermalEditor.dll` | `D3CEF2A724F6E1E96AE76F8642630AFDE07B56D44B0C091BC951B7FA3B6C2424` | `BACA5B0846CC3B238F9B1149996A080A3C22D44D721740F122645A9D2F101EF6` |
| `UCThermalEditor.dll.sha256` | New file | `05C0FF6A3496147A47D2BB5886F4BCBF4D47945A742D46E6E3C2D04D24DC8D33` |

The originals for this round are in the path-preserved backup. Keep the DLL and its matching checksum together when copying the build to another Windows Editor installation. Desktop acceptance and distribution readiness are tracked in the hybrid report. [Backup manifest](UC_hybrid_backup/suite-09-integrity/before.sha256) · [Hybrid report](UC_HYBRID_REPORT_2026-11-29.md)
