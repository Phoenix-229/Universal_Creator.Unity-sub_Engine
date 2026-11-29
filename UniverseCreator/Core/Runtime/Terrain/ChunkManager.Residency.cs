// UC-T09-04: the existing commit pump owns bounded native retirement and exact dormant restoration.
using System;
using System.Collections.Generic;
#if UNITY_EDITOR
using System.IO;
using System.Threading.Tasks;
#endif
using UnityEngine;
using UniverseCreator.Nodes;

namespace UniverseCreator.TerrainSystem
{
    public partial class ChunkManager
    {
        private long dormantTerrainBytes;
        private int dormantTerrainCount, dormantEpoch = 1, lastDormantBudget;
        private Chunk residencyChunk;
#if UNITY_EDITOR
        private Task<(UCTerrainDormantState.RebuildGrids Grids, ProductMemoryBudget.Lease GridMemory,
            ProductMemoryBudget.Lease BaselineMemory)> archiveRestoreRead;
        private Task archiveRestoreRetirement;
        private UCTerrainRebuildArchive sceneTerrainArchive;
        private UCTerrainDormantState[] sceneTerrainCells;
        private bool sceneArchiveRestorePending;
#endif

        private bool HasTerrainResidencyWork => residencyChunk != null
#if UNITY_EDITOR
            || sceneArchiveRestorePending
#endif
            ;

        private void RequestMissingTerrain(UniverseCreatorObject world, Chunk chunk)
        {
#if UNITY_EDITOR
            if (HasAcceptedTerrainArchive)
            {
                if (sceneTerrainArchive != null && chunk.data == null && chunk.residencyFailure == null)
                    sceneArchiveRestorePending = true;
                return;
            }
#endif
            if (world.graph != null) QueueGenerate(world, chunk);
        }

        /// <summary>Bytes reserved for this world's recoverable dormant native payloads, including capture scratch. Excludes engine/driver overhead; main-thread observation.</summary>
        public long DormantTerrainBytes => dormantTerrainBytes;
        /// <summary>Number of terrain holders currently carrying this manager's recoverable payload; bounded to 64.</summary>
        public int DormantTerrainCount => dormantTerrainCount;
        /// <summary>Latest retirement/restoration refusal. Empty until a failure; accepted native content or its serialized recovery payload remains intact.</summary>
        public string TerrainResidencyDiagnostic { get; private set; } = string.Empty;

        /// <summary>Retries refused dormant terrain work through the existing bounded commit pump on the main thread; does not allocate, bake or activate terrain synchronously.</summary>
        /// <returns>Number of restoration failures cleared. Zero also permits a new retirement attempt after a cache refusal; a missing owner leaves work unchanged.</returns>
        /// <remarks>Use after correcting a saved payload or freeing memory. Failed retry keeps its payload and reports the new cause; normal budget-release retries require increased headroom.</remarks>
        public int RetryTerrainResidency()
        {
            if (Owner == null) return 0;
            int retried = 0;
            foreach (var chunk in pool)
                if (chunk.residencyFailure != null) { chunk.residencyFailure = null; retried++; }
            dormantEpoch++;
            TerrainResidencyDiagnostic = string.Empty;
#if UNITY_EDITOR
            if (HasAcceptedTerrainArchive) LoadSceneTerrainArchive(Owner);
#endif
            FarTerrainDiagnostic = string.Empty; // UC-T09-04: the incremented epoch retries distant display through the same authority.
            readinessRefreshPending = true; regionDemandChanged = true;
            return retried;
        }

        private bool HasDormantTerrain(Chunk chunk)
        {
            if (chunk.dormantChecked) return chunk.dormantTerrain != null;
            chunk.dormantChecked = true;
            if (chunk.go != null) chunk.dormantTerrain = chunk.go.GetComponent<UCTerrainDormantState>();
            return chunk.dormantTerrain != null;
        }

        private bool TryRetireDormantTerrain(UniverseCreatorObject world, Chunk chunk)
        {
            if (!world.retireDormantTerrain || !chunk.ownsCommittedData || chunk.data == null ||
                chunk.terrain == null || chunk.terrain.terrainData != chunk.data || chunk.resident || chunk.inFlight ||
                chunk.commit != null || chunk.publicationInProgress || HasDormantTerrain(chunk) ||
                chunk.residencyAttemptEpoch == dormantEpoch) return false;
            chunk.residencyAttemptEpoch = dormantEpoch;
            ProductMemoryBudget.Lease memory = null;
            UCTerrainDormantState state = null;
            try
            {
                long bytes = UCTerrainDormantState.EstimateCaptureBytes(chunk.data);
                if (dormantTerrainCount >= 64 || bytes > (long)world.dormantTerrainBudgetMiB * 1024 * 1024 - dormantTerrainBytes)
                {
                    TerrainResidencyDiagnostic = "Dormant cache is full (64 holders or authored MiB cap); cell " + chunk.cell + " retains its native content.";
                    return false;
                }
                memory = world.ProductMemory.Reserve(bytes);
                state = UCTerrainDormantState.Capture(chunk.terrain);
                // Snapshot completion precedes detachment. Do not withdraw accepted immutable ground/channel publication.
                TerrainData previous = chunk.data;
                chunk.terrain.terrainData = null;
                if (chunk.readinessCollider == null && chunk.go != null) chunk.readinessCollider = chunk.go.GetComponent<TerrainCollider>();
                if (chunk.readinessCollider != null) { chunk.readinessCollider.enabled = false; chunk.readinessCollider.terrainData = null; }
                chunk.dormantTerrain = state; chunk.dormantChecked = true;
                chunk.dormantMemory = memory; chunk.dormantBytes = bytes;
                dormantTerrainBytes += bytes; dormantTerrainCount++;
                chunk.data = null; chunk.ownsCommittedData = false;
                DestroyCommitData(previous, chunk.committedNativeMemory); chunk.committedNativeMemory = null;
                memory = null; state = null;
                return true;
            }
            catch (Exception error)
            {
                TerrainResidencyDiagnostic = "Cell " + chunk.cell + " retirement refused: " + error.Message;
                return false;
            }
            finally { memory?.Dispose(); if (state != null) UCTerrainDormantState.DestroyState(state); }
        }

        private void AdmitDormantMemory(UniverseCreatorObject world, Chunk chunk)
        {
            if (chunk.dormantMemory == null)
            {
                // Recovery after domain reload re-admits serialized bytes before allocating a replacement.
                long bytes = chunk.dormantTerrain.PayloadBytes + 256 * 1024;
                if (dormantTerrainCount >= 64 || bytes > (long)world.dormantTerrainBudgetMiB * 1024 * 1024 - dormantTerrainBytes)
                    throw new InvalidOperationException("Serialized dormant terrain exceeds the authored recovery cache cap.");
                chunk.dormantMemory = world.ProductMemory.Reserve(bytes); chunk.dormantBytes = bytes;
                dormantTerrainBytes += bytes; dormantTerrainCount++;
            }
        }

        private IEnumerable<ChunkCommitStep> RestoreDormantTerrain(UniverseCreatorObject world, Chunk chunk)
        {
            if (!HasDormantTerrain(chunk)) yield break;
            UCTerrainDormantState state = chunk.dormantTerrain;
            state.ValidatePayload(); AdmitDormantMemory(world, chunk);
            ReleaseFarTerrain(chunk); // UC-T09-04: near admission cannot be starved by its own distant native copy.
            TerrainData restored = null;
            ProductMemoryBudget.Lease native = null, baselineMemory = null;
            try
            {
                native = world.ProductMemory.Reserve(0, checked(state.PayloadBytes * 2));
                // UC-T09-04: release upload scratch before yielding the publication step.
                using (world.ProductMemory.Reserve(state.UploadScratchBytes))
                {
                    restored = new TerrainData { name = "UC Terrain " + chunk.cell };
                    foreach (var step in state.RestoreStages(restored)) yield return step;
                }
                if (chunk.go == null || chunk.terrain == null || chunk.dormantTerrain != state) yield break;
                float[,] recoveredBaseline = null;
                if (chunk.appliedHeights == null)
                {
                    // Scene/domain recovery has no managed baseline, matching the existing native adoption contract.
                    baselineMemory = world.ProductMemory.Reserve(64L + (long)restored.heightmapResolution * restored.heightmapResolution * 4);
                    recoveredBaseline = restored.GetHeights(0, 0, restored.heightmapResolution, restored.heightmapResolution);
                }
                // Keep restoration detached until every height, hole, alpha, tree and detail upload succeeds.
                chunk.terrain.terrainData = restored;
                if (chunk.readinessCollider == null) chunk.readinessCollider = chunk.go.GetComponent<TerrainCollider>();
                if (chunk.readinessCollider != null) chunk.readinessCollider.terrainData = restored;
                chunk.data = restored; chunk.resolution = restored.heightmapResolution; chunk.ownsCommittedData = true;
                chunk.committedNativeMemory = native; native = null; restored = null;
                // UC Scene/Play repair: the fully recovered native identity is accepted; its river beds are not a new pristine bake.
                chunk.restoredAcceptedData = chunk.data;
                // Accepted baseline arrays stay unchanged: later Save Manual Edits must still see sculpt deltas.
                if (recoveredBaseline != null)
                {
                    chunk.flatHeightsMemory?.Dispose(); chunk.flatHeightsMemory = baselineMemory; baselineMemory = null;
                    chunk.appliedHeights = recoveredBaseline;
                    chunk.applied = true;
                }
                ReleaseDormantPayload(chunk); chunk.residencyFailure = null;
                readinessRefreshPending = true; streamWindowChanged = true; regionDemandChanged = true;
                yield return new ChunkCommitStep(ChunkCommitStage.PublishContent);
            }
            finally
            {
                if (restored != null) { DestroyCommitData(restored, native); native = null; }
                native?.Dispose(); baselineMemory?.Dispose();
            }
        }

#if UNITY_EDITOR
        [Serializable]
        private sealed class TerrainArchiveRevision
        {
            [SerializeField] internal string ProjectDirectory, World, Revision;
            [SerializeField] internal GameObject Holders;
            [SerializeField] internal UCTerrainDormantState[] Cells;
            [SerializeField] internal bool BoundedNative;
            [SerializeField] internal int NativeCentreX, NativeCentreZ, NativeRadius;

            internal bool RetainsNative(Coord cell) => !BoundedNative ||
                DualLODSystem.RingDistance(cell.x, cell.z, NativeCentreX, NativeCentreZ) <= NativeRadius;
        }

        [SerializeField, HideInInspector] private TerrainArchiveRevision acceptedTerrainArchive;
        private TerrainArchiveCapture acceptedArchiveMemory;

        internal bool HasAcceptedTerrainArchive => !string.IsNullOrEmpty(acceptedTerrainArchive?.Revision);

        private void LoadSceneTerrainArchive(UniverseCreatorObject world)
        {
            sceneTerrainArchive = null;
            sceneTerrainCells = null;
            sceneArchiveRestorePending = false;
            if (!HasAcceptedTerrainArchive) return;

            try
            {
                var archive = OpenAcceptedTerrainArchive(out var cells);
                float cellSize = world.GetChunkSize();
                var size = new Vector3(cellSize, world.maxHeightMeters, cellSize);
                if (archive.GridSide != world.chunkCountPerSide)
                    throw new InvalidDataException("The saved terrain archive does not match the world's grid side.");
                int resolution = world.GetChunkResolution();
                foreach (var state in cells)
                    if (!state.MatchesRebuildLayout(size, resolution))
                        throw new InvalidDataException("The saved terrain archive does not match the world's cell size or height resolution.");

                sceneTerrainCells = cells;
                sceneTerrainArchive = archive;
                sceneArchiveRestorePending = true;
                TerrainResidencyDiagnostic = string.Empty;
            }
            catch (Exception error) when (error is IOException || error is InvalidDataException ||
                error is UnauthorizedAccessException || error is ArgumentException)
            {
                TerrainResidencyDiagnostic = "The saved terrain archive could not be opened: " + error.Message;
                Debug.LogWarning("Universe Creator: " + TerrainResidencyDiagnostic, this);
            }
        }

        // UC repair 37: evaluate a terrain raster in cell order so a contour or
        // coast scan only decodes each intersected cell once and holds one lattice.
        internal async Task FillArchivedGroundRasterAsync(float[] heights, int width, int depth,
            Vector2 first, Vector2 pitch)
        {
            if (width < 1 || depth < 1 || heights == null || heights.Length != checked(width * depth) ||
                !float.IsFinite(first.x) || !float.IsFinite(first.y) ||
                !(pitch.x > 0f) || !(pitch.y > 0f) || !float.IsFinite(pitch.x) || !float.IsFinite(pitch.y))
                throw new ArgumentException("A terrain raster requires an exact sample buffer, a finite origin and positive finite spacing.");

            var world = Owner;
            var capture = archiveCapture;
            bool candidate = capture != null && capture.SettledBytes == 0;
            var archive = candidate ? capture.Archive : sceneTerrainArchive;
            if (world == null || archive == null || (candidate && capture.NextSeamCell != capture.Side * capture.Side))
                throw new InvalidOperationException("A settled terrain archive is required to sample ground.");

            int side = archive.GridSide;
            Vector3 origin = WorldMinCorner(world);
            float cellSize = world.GetChunkSize(), span = world.maxHeightMeters;
            bool Current() => this != null && world != null && (candidate
                ? archiveCapture == capture && world.GenerationScheduler.IsCurrent(capture.Run)
                : sceneTerrainArchive == archive);

            // Outside the world is a closed edge for the lake contour solver.
            int CellAt(float offset)
            {
                if (offset < 0f) return -1;
                if (offset > cellSize * side) return side;
                return Mathf.Min(Mathf.FloorToInt(offset / cellSize), side - 1);
            }
            Array.Fill(heights, float.PositiveInfinity);
            for (int z = 0; z < depth;)
            {
                int cz = CellAt(first.y + z * pitch.y - origin.z);
                int nextZ = z + 1;
                while (nextZ < depth && CellAt(first.y + nextZ * pitch.y - origin.z) == cz) nextZ++;
                if (cz >= 0 && cz < side)
                {
                    for (int x = 0; x < width;)
                    {
                        int cx = CellAt(first.x + x * pitch.x - origin.x);
                        int nextX = x + 1;
                        while (nextX < width && CellAt(first.x + nextX * pitch.x - origin.x) == cx) nextX++;
                        if (cx >= 0 && cx < side)
                        {
                            if (!Current()) throw new OperationCanceledException("The terrain raster revision was superseded.");
                            var state = candidate ? capture.Cells[new Coord(cx, cz)].State : sceneTerrainCells[cz * side + cx];
                            var sample = await archive.ReadHeightCellAsync(cx, cz, state, world.ProductMemory, pristine: false);
                            using (sample.Memory)
                            {
                                if (!Current()) throw new OperationCanceledException("The terrain raster revision was superseded.");
                                float cellX = origin.x + cx * cellSize, cellZ = origin.z + cz * cellSize;
                                for (int row = z; row < nextZ; row++)
                                {
                                    float v = Mathf.Clamp01((first.y + row * pitch.y - cellZ) / cellSize);
                                    for (int col = x; col < nextX; col++)
                                    {
                                        float u = Mathf.Clamp01((first.x + col * pitch.x - cellX) / cellSize);
                                        heights[row * width + col] = origin.y + SampleHeightLattice(sample.Heights, u, v) * span;
                                    }
                                }
                            }
                        }
                        x = nextX;
                    }
                }
                z = nextZ;
            }
        }

        internal bool TryGetArchiveSettlementBounds(out Bounds bounds)
        {
            bounds = default;
            var world = Owner;
            var capture = archiveCapture;
            if (world == null || capture == null || capture.SettledBytes != 0 ||
                capture.NextNativeLink != capture.Side * capture.Side ||
                !world.GenerationScheduler.IsCurrent(capture.Run)) return false;
            float width = world.GetChunkSize() * capture.Side;
            var size = new Vector3(width, world.maxHeightMeters, width);
            bounds = new Bounds(WorldMinCorner(world) + size * 0.5f, size);
            return true;
        }

        // UC repair 37: a water mesh can be rotated. Group its exact world-space
        // samples by cell so only one archived height lattice is leased at a time.
        internal async Task FillArchivedWaterGroundAsync(float[] heights, int width, int depth,
            Vector2 first, Vector2 column, Vector2 row, bool pristine)
        {
            var world = Owner;
            var capture = archiveCapture;
            bool candidate = capture != null && capture.SettledBytes == 0;
            var archive = candidate ? capture.Archive : sceneTerrainArchive;
            if (world == null || archive == null ||
                (candidate && capture.NextSeamCell != capture.Side * capture.Side))
                throw new InvalidOperationException("A settled terrain archive is required to sample water ground.");

            void RequireCurrent()
            {
                if (this == null || world == null || (candidate
                    ? archiveCapture != capture || !world.GenerationScheduler.IsCurrent(capture.Run)
                    : sceneTerrainArchive != archive || (archiveCapture != null && archiveCapture.SettledBytes == 0)))
                    throw new OperationCanceledException("The water ground revision was superseded.");
            }

            int side = archive.GridSide;
            Vector3 origin = WorldMinCorner(world);
            float cellSize = world.GetChunkSize(), extent = cellSize * side, span = world.maxHeightMeters;
            using var indexMemory = world.ProductMemory.Reserve(128L + (long)heights.Length * sizeof(int) +
                80L * Math.Min(heights.Length, side * side));
            var next = new int[heights.Length];
            var heads = new Dictionary<Coord, int>();
            Vector2 Offset(int i) => first + (i % width) * column + (i / width) * row - new Vector2(origin.x, origin.z);
            Array.Fill(heights, float.PositiveInfinity);
            for (int i = 0; i < width * depth; i++)
            {
                Vector2 offset = Offset(i);
                if (!(offset.x >= 0f && offset.y >= 0f && offset.x <= extent && offset.y <= extent)) continue;
                var cell = new Coord(Mathf.Min((int)(offset.x / cellSize), side - 1),
                    Mathf.Min((int)(offset.y / cellSize), side - 1));
                next[i] = heads.TryGetValue(cell, out int previous) ? previous : -1;
                heads[cell] = i;
            }

            RequireCurrent();
            foreach (var entry in heads)
            {
                var cell = entry.Key;
                var state = candidate ? capture.Cells[cell].State : sceneTerrainCells[cell.z * side + cell.x];
                // Native heights can contain a later carve or sculpt than the cell
                // file during settlement. Use that same revision when it is resident.
                if (!pristine && byCell.TryGetValue(cell, out var chunk) && chunk.data != null &&
                    chunk.terrain != null && chunk.terrain.terrainData == chunk.data &&
                    (!candidate || capture.Run.Equals(chunk.publicationRun)))
                {
                    SampleCell(entry.Value, chunk.data, null, cell);
                    continue;
                }

                var sample = await archive.ReadHeightCellAsync(cell.x, cell.z, state, world.ProductMemory, pristine);
                using (sample.Memory)
                {
                    RequireCurrent();
                    SampleCell(entry.Value, null, sample.Heights, cell);
                }
            }

            void SampleCell(int head, TerrainData native, float[,] lattice, Coord cell)
            {
                for (int i = head; i >= 0; i = next[i])
                {
                    Vector2 offset = Offset(i);
                    float u = Mathf.Clamp01(offset.x / cellSize - cell.x);
                    float v = Mathf.Clamp01(offset.y / cellSize - cell.z);
                    heights[i] = origin.y + (native != null
                        ? native.GetInterpolatedHeight(u, v)
                        : SampleHeightLattice(lattice, u, v) * span);
                }
            }
        }

        private void QueueSceneTerrainRestore()
        {
            if (!sceneArchiveRestorePending || IsRebuildingAll ||
                (archiveCapture != null && archiveCapture.SettledBytes == 0) ||
                (archiveRestoreRetirement != null && !archiveRestoreRetirement.IsCompleted)) return;

            foreach (var chunk in pool)
            {
                if (!chunk.resident || !IsLiveCell(Owner, chunk) || chunk.residencyFailure != null || chunk.data != null || chunk.inFlight ||
                    chunk.terrain == null || chunk.terrain.terrainData != null || HasDormantTerrain(chunk) ||
                    !acceptedTerrainArchive.RetainsNative(chunk.cell)) continue;
                var cell = chunk.cell;
                int index = cell.z * sceneTerrainArchive.GridSide + cell.x;
                if (TryQueueArchivedTerrainRestore(cell, sceneTerrainCells[index], sceneTerrainArchive)) return;
            }

            sceneArchiveRestorePending = false;
        }

        // UC repair 37: a generation owns its detached archive and temporary recovery holders.
        // The scene's accepted revision is separate from these candidates.
        private sealed class TerrainArchiveCapture
        {
            internal readonly GenerationRunId Run;
            internal readonly UCTerrainRebuildArchive Archive;
            internal readonly TerrainArchiveRevision SceneRevision;
            internal readonly int Side;
            internal readonly Dictionary<Coord, (UCTerrainDormantState State, ProductMemoryBudget.Lease Memory, long Bytes)> Cells = new();
            internal readonly Dictionary<Chunk, ArchiveGroundRecovery> ReplacedGround = new();
            internal readonly Queue<Coord> SurfaceRefreshQueue = new();
            internal readonly HashSet<Coord> SurfaceRefreshPending = new();
            internal int NextSeamCell, NextNativeLink;
            internal Task<bool> SeamWrite, SurfaceWrite;
            internal Task WaterStep, PreparePublication;
            internal long SettledBytes;

            internal TerrainArchiveCapture(GenerationRunId run, UCTerrainRebuildArchive archive, TerrainArchiveRevision sceneRevision, int side)
            {
                Run = run; Archive = archive; SceneRevision = sceneRevision; Side = side;
            }
        }

        // UC repair 37: the previous attached terrain remains the recovery source
        // until the manifest accepts the candidate. Keep its existing reservations.
        private sealed class ArchiveGroundRecovery
        {
            internal readonly TerrainData Data, RestoredData;
            internal readonly float[,] Applied, Pristine;
            internal readonly ProductMemoryBudget.Lease Native, Heights, PristineMemory, Flat;
            internal readonly GenerationRunId Run;
            internal readonly string PublicationOwner;
            internal readonly bool OwnsData, Baked, HasCarves, ArchiveCarveOrShape, PresentationPending;

            internal ArchiveGroundRecovery(Chunk chunk)
            {
                Data = chunk.data; RestoredData = chunk.restoredAcceptedData;
                Applied = chunk.appliedHeights; Pristine = chunk.graphHeights;
                Native = chunk.committedNativeMemory; Heights = chunk.committedHeightsMemory;
                PristineMemory = chunk.committedPristineMemory; Flat = chunk.flatHeightsMemory;
                Run = chunk.publicationRun; PublicationOwner = chunk.publicationOwner;
                OwnsData = chunk.ownsCommittedData; Baked = chunk.bakedThisSession;
                HasCarves = chunk.hasCarves; ArchiveCarveOrShape = chunk.archiveCarveOrShape;
                PresentationPending = chunk.presentationPending;
            }
        }

        private TerrainArchiveCapture archiveCapture;
        private Chunk archiveCaptureChunk;
        private Task<(UCTerrainDormantState State, ProductMemoryBudget.Lease Memory, long Bytes)> archiveCaptureWrite;
        internal Task ArchiveCaptureRetirement { get; private set; } = Task.CompletedTask;
        internal int CapturedArchiveCellCount => archiveCapture?.Cells.Count ?? 0;
        internal long SettledArchiveBytes => archiveCapture?.SettledBytes ?? 0;

        // Task 37: scatter retained on a detached chunk may still own graph outputs.
        internal (long ScatterBytes, long DetachedScatterBytes) MeasureArchiveScatterMemory()
        {
            long scatter = 0, detached = 0;
            foreach (Chunk chunk in pool)
            {
                long bytes = (chunk.committedOutputMemory?.Entry.Managed ?? 0) + (chunk.graphScatterMemory?.Entry.Managed ?? 0);
                scatter += bytes;
                if (!HasAttachedTerrain(chunk)) detached += bytes;
            }
            return (scatter, detached);
        }

        // UC repair 37: while the bounded candidate is being built, neither the old
        // surface nor its edge samples belong to the candidate's seam weld.
        private bool UsesCurrentArchiveSeam(Chunk chunk) => archiveCapture == null ||
            !archiveCapture.SceneRevision.BoundedNative || archiveCapture.SettledBytes != 0 ||
            archiveCapture.Run.Equals(chunk.publicationRun);

        private void BeginArchiveCapture(string root, int side, GenerationRunId run, bool boundNative, Coord centre, int radius)
        {
            string projectRoot = Path.GetDirectoryName(Application.dataPath);
            string relativeRoot = Path.GetRelativePath(projectRoot, Path.GetFullPath(root));
            root = ResolveArchiveDirectory(relativeRoot);
            if (!Guid.TryParseExact(acceptedTerrainArchive?.World, "N", out Guid world) || world == Guid.Empty)
                world = Guid.NewGuid();
            Guid revision = Guid.NewGuid();
            var cells = new UCTerrainDormantState[checked(side * side)];
            var archive = UCTerrainRebuildArchive.Begin(root, world, revision, side);
            var holders = new GameObject("UC Terrain Archive Candidate") { hideFlags = HideFlags.DontSave };
            holders.SetActive(false);
            holders.transform.SetParent(transform, false);
            archiveCapture = new TerrainArchiveCapture(run, archive, new TerrainArchiveRevision
            {
                ProjectDirectory = relativeRoot, World = world.ToString("N"), Revision = revision.ToString("N"),
                Holders = holders, Cells = cells,
                BoundedNative = boundNative, NativeCentreX = centre.x, NativeCentreZ = centre.z, NativeRadius = radius
            }, side);
        }

        private static string ResolveArchiveDirectory(string relativePath)
        {
            if (string.IsNullOrEmpty(relativePath) || Path.IsPathRooted(relativePath))
                throw new InvalidDataException("A terrain archive requires a project-relative directory.");
            string projectPrefix = Path.GetDirectoryName(Application.dataPath) + Path.DirectorySeparatorChar;
            string root = Path.GetFullPath(Path.Combine(projectPrefix, relativePath));
            var comparison = Path.DirectorySeparatorChar == '\\' ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            if (!root.StartsWith(projectPrefix, comparison))
                throw new InvalidDataException("A terrain archive directory must be inside the Unity project.");
            return root;
        }

        // UC repair 37: reopen from scene references after a reload, without recapturing live terrain.
        internal UCTerrainRebuildArchive OpenAcceptedTerrainArchive(out UCTerrainDormantState[] cells)
        {
            cells = null;
            var saved = acceptedTerrainArchive;
            if (string.IsNullOrEmpty(saved?.Revision)) return null;
            if (!Guid.TryParseExact(saved.World, "N", out Guid world) || !Guid.TryParseExact(saved.Revision, "N", out Guid revision) ||
                saved.Holders == null || saved.Holders.transform.parent != transform || saved.Cells == null)
                throw new InvalidDataException("The saved terrain archive is missing its owned scene metadata.");
            var archive = UCTerrainRebuildArchive.OpenPublished(ResolveArchiveDirectory(saved.ProjectDirectory), world, revision);
            if (saved.Cells.Length != archive.GridSide * archive.GridSide)
                throw new InvalidDataException("The saved terrain archive metadata does not match its grid size.");
            foreach (var cell in saved.Cells)
                if (cell == null || cell.transform.parent != saved.Holders.transform)
                    throw new InvalidDataException("The saved terrain archive is missing cell metadata.");
            cells = saved.Cells;
            return archive;
        }

        private void AcceptArchiveRevision(TerrainArchiveCapture capture)
        {
            var previous = acceptedTerrainArchive?.Holders;
            ReleaseAcceptedArchiveMemory();
            acceptedArchiveMemory = capture;
            acceptedTerrainArchive = capture.SceneRevision;
            var holders = acceptedTerrainArchive.Holders;
            holders.name = "UC Terrain Archive";
            holders.hideFlags = HideFlags.HideInHierarchy;
            foreach (var cell in acceptedTerrainArchive.Cells)
                cell.gameObject.hideFlags = HideFlags.None;
            LoadSceneTerrainArchive(Owner);
            foreach (var ground in capture.ReplacedGround.Values)
            {
                if (ground.PublicationOwner != null)
                    RiverChannelRegistry.Withdraw(ground.Run.WorldId, ground.PublicationOwner);
                if (ground.OwnsData) DestroyCommitData(ground.Data, ground.Native);
                ground.Heights?.Dispose();
                ground.PristineMemory?.Dispose();
                ground.Flat?.Dispose();
            }
            capture.ReplacedGround.Clear();
            if (previous != null && previous.transform.parent == transform && previous != holders)
                UnityEngine.Object.DestroyImmediate(previous);
            UnityEditor.EditorUtility.SetDirty(this);
            if (gameObject.scene.IsValid() && gameObject.scene.isLoaded && (gameObject.hideFlags & HideFlags.DontSaveInEditor) == 0)
                UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(gameObject.scene);
        }

        private void ReleaseAcceptedArchiveMemory()
        {
            if (acceptedArchiveMemory == null) return;
            foreach (var cell in acceptedArchiveMemory.Cells.Values) cell.Memory.Dispose();
            acceptedArchiveMemory = null;
        }

        private bool TryStartArchiveCapture(UniverseCreatorObject world, Chunk chunk)
        {
            var capture = archiveCapture;
            if (capture == null || !capture.Run.Equals(chunk.publicationRun) ||
                !world.GenerationScheduler.IsCurrent(capture.Run) || capture.Cells.ContainsKey(chunk.cell)) return false;

            var holder = new GameObject("UC Archive Cell " + chunk.cell) { hideFlags = HideFlags.DontSave };
            holder.transform.SetParent(capture.SceneRevision.Holders.transform, false);
            // UC repair 37: keep track of cells that may need to fill a withdrawn cut later.
            Bounds bounds = ChunkWorldBounds(chunk);
            float spacing = bounds.size.x / (chunk.data.heightmapResolution - 1);
            chunk.archiveCarveOrShape = WaterCarveRegistry.CountAffecting(world, bounds) > 0 ||
                TerrainShapeApplier.Affects(ShapeRequests, bounds, chunk.graphHeights, world.maxHeightMeters, spacing);
            archiveCaptureChunk = chunk;
            archiveCaptureWrite = capture.Archive.CaptureCellAsync(chunk.cell.x, chunk.cell.z, chunk.data,
                holder, chunk.appliedHeights, chunk.graphHeights, world.ProductMemory);
            return true;
        }

        private bool FinishArchiveCapture(UniverseCreatorObject world)
        {
            if (archiveCaptureWrite == null) return true;
            if (!world.GenerationScheduler.IsCurrent(archiveCapture.Run))
            {
                RetireArchiveCapture();
                return true;
            }
            if (!archiveCaptureWrite.IsCompleted) return false;

            Chunk chunk = archiveCaptureChunk;
            var write = archiveCaptureWrite;
            archiveCaptureChunk = null;
            archiveCaptureWrite = null;
            try
            {
                var saved = write.GetAwaiter().GetResult();
                var capture = archiveCapture;
                capture.Cells.Add(chunk.cell, saved);
                capture.SceneRevision.Cells[chunk.cell.z * capture.Side + chunk.cell.x] = saved.State;
                // UC repair 37: disk owns accepted outer cells before releasing their native allocation.
                if (!capture.SceneRevision.RetainsNative(chunk.cell) && !TryRetireCapturedTerrain(chunk.cell))
                    throw new InvalidOperationException("The captured terrain could not release its native allocation while preserving its ground queries.");
            }
            catch (Exception error)
            {
                world.GenerationScheduler.Cancel(archiveCapture.Run);
                RetireArchiveCapture();
                FailBakeInputCapture(world, "Terrain archive capture failed at " + chunk.cell + ": " + error.Message, error);
            }
            return true;
        }

        // UC repair 37: only the current candidate's durable cell can replace its native
        // allocation. Keep publication metadata and edge witnesses for settlement.
        internal bool TryRetireCapturedTerrain(Coord cell)
        {
            var capture = archiveCapture;
            var world = Owner;
            if (Application.isPlaying || world == null || capture == null || capture.SettledBytes != 0 ||
                !world.GenerationScheduler.IsCurrent(capture.Run) || !capture.Cells.ContainsKey(cell) ||
                !byCell.TryGetValue(cell, out var chunk) || !capture.Run.Equals(chunk.publicationRun) ||
                !chunk.ownsCommittedData || !HasAttachedTerrain(chunk) || chunk.inFlight || chunk.commit != null ||
                chunk.publicationInProgress || capture.SurfaceRefreshPending.Contains(cell)) return false;

            if (!RiverChannelRegistry.UpdateArchiveGround(world, chunk.publicationRun, chunk.publicationOwner)) return false;
            var data = chunk.data;
            var memory = chunk.committedNativeMemory;
            chunk.terrain.SetNeighbors(null, null, null, null);
            chunk.terrain.terrainData = null;
            if (chunk.readinessCollider == null) chunk.readinessCollider = chunk.go.GetComponent<TerrainCollider>();
            if (chunk.readinessCollider != null)
            {
                chunk.readinessCollider.enabled = false;
                chunk.readinessCollider.terrainData = null;
            }
            chunk.data = null;
            chunk.restoredAcceptedData = null;
            chunk.ownsCommittedData = false;
            chunk.committedNativeMemory = null;
            chunk.appliedHeights = null;
            chunk.graphHeights = null;
            chunk.committedHeightsMemory?.Dispose(); chunk.committedHeightsMemory = null;
            chunk.committedPristineMemory?.Dispose(); chunk.committedPristineMemory = null;
            chunk.flatHeightsMemory?.Dispose(); chunk.flatHeightsMemory = null;
            DestroyCommitData(data, memory);
            StitchAround(chunk);
            readinessRefreshPending = true;
            return true;
        }

        private void RetireArchiveCapture()
        {
            var capture = archiveCapture;
            if (capture == null) return;
            var write = archiveCaptureWrite;
            archiveCapture = null;
            archiveCaptureChunk = null;
            archiveCaptureWrite = null;
            if (capture.SettledBytes == 0) RestoreReplacedArchiveGround(capture);
            ArchiveCaptureRetirement = RetireArchiveCaptureAsync(ArchiveCaptureRetirement, capture, write);
        }

        private void RestoreReplacedArchiveGround(TerrainArchiveCapture capture)
        {
            foreach (var pair in capture.ReplacedGround)
            {
                var chunk = pair.Key;
                var old = pair.Value;
                var candidate = chunk.data;
                var candidateMemory = chunk.committedNativeMemory;
                chunk.committedHeightsMemory?.Dispose();
                chunk.committedPristineMemory?.Dispose();
                chunk.flatHeightsMemory?.Dispose();
                chunk.data = old.Data; chunk.ownsCommittedData = old.OwnsData;
                chunk.committedNativeMemory = old.Native; chunk.committedHeightsMemory = old.Heights;
                chunk.committedPristineMemory = old.PristineMemory; chunk.flatHeightsMemory = old.Flat;
                chunk.appliedHeights = old.Applied; chunk.graphHeights = old.Pristine;
                chunk.bakedThisSession = old.Baked; chunk.restoredAcceptedData = old.RestoredData;
                chunk.hasCarves = old.HasCarves; chunk.archiveCarveOrShape = old.ArchiveCarveOrShape;
                chunk.presentationPending = old.PresentationPending;
                if (capture.Run.Equals(chunk.publicationRun) && chunk.publicationOwner != null)
                    RiverChannelRegistry.Withdraw(chunk.publicationRun.WorldId, chunk.publicationOwner);
                chunk.publicationRun = old.Run; chunk.publicationOwner = old.PublicationOwner;
                chunk.terrain.terrainData = old.Data;
                if (chunk.readinessCollider == null) chunk.readinessCollider = chunk.go.GetComponent<TerrainCollider>();
                if (chunk.readinessCollider != null) chunk.readinessCollider.terrainData = old.Data;
                if (old.Data != null) chunk.resolution = old.Data.heightmapResolution;
                if (old.Applied != null) SeamWelder.Capture(old.Applied, chunk.edges);
                else if (chunk.edges != null) chunk.edges.ready = false;
                DestroyCommitData(candidate, candidateMemory);
                SetChunkLive(chunk, chunk.resident && HasAcceptedTerrain(Owner, chunk));
            }
            foreach (var chunk in capture.ReplacedGround.Keys) StitchAround(chunk);
            capture.ReplacedGround.Clear();
            if (sceneTerrainArchive != null) sceneArchiveRestorePending = true;
            readinessRefreshPending = true;
        }

        // UC repair 37: settle lower coordinates first, then link native neighbours
        // after both live and saved height corrections are complete.
        private bool PumpArchiveSeams(UniverseCreatorObject world)
        {
            var capture = archiveCapture;
            Coord cell = default;
            try
            {
                if (capture.SeamWrite != null)
                {
                    if (!capture.SeamWrite.IsCompleted) return false;
                    cell = ArchiveCellAt(capture, capture.NextSeamCell);
                    var completed = capture.SeamWrite;
                    capture.SeamWrite = null;
                    completed.GetAwaiter().GetResult();
                    capture.NextSeamCell++;
                }

                int count = capture.Side * capture.Side;
                while (capture.NextSeamCell < count && !CommitBudgetSpent(world))
                {
                    double started = Time.realtimeSinceStartupAsDouble;
                    cell = ArchiveCellAt(capture, capture.NextSeamCell);
                    if (byCell.TryGetValue(cell, out Chunk chunk)) WeldAcceptedChunk(chunk, includeHidden: true);

                    var write = WeldArchivedCellAsync(cell, capture.Cells[cell].State, capture.Archive, world.ProductMemory);
                    RecordCommitStep(world, new ChunkCommitStep(ChunkCommitStage.Stitch), started);
                    if (!write.IsCompleted)
                    {
                        capture.SeamWrite = write;
                        return false;
                    }
                    write.GetAwaiter().GetResult();
                    capture.NextSeamCell++;
                }

                if (capture.NextSeamCell != count) return false;
                while (capture.NextNativeLink < count && !CommitBudgetSpent(world))
                {
                    double started = Time.realtimeSinceStartupAsDouble;
                    cell = ArchiveCellAt(capture, capture.NextNativeLink);
                    StitchOne(cell);
                    RecordCommitStep(world, new ChunkCommitStep(ChunkCommitStage.Stitch), started);
                    capture.NextNativeLink++;
                }
                return capture.NextNativeLink == count;
            }
            catch (Exception error)
            {
                world.GenerationScheduler.Cancel(capture.Run);
                RetireArchiveCapture();
                FailBakeInputCapture(world, "Terrain archive seam settlement failed at " + cell + ": " + error.Message, error);
                return false;
            }
        }

        private static Coord ArchiveCellAt(TerrainArchiveCapture capture, int index) =>
            new Coord(index % capture.Side, index / capture.Side);

        // UC repair 37: an after-settle action can start one raster-backed water step.
        // The normal commit pump waits for it before dequeuing the next action.
        internal void StartArchiveWaterStep(Func<Task> step)
        {
            var capture = archiveCapture;
            if (capture == null || capture.SettledBytes != 0 || capture.WaterStep != null)
                throw new InvalidOperationException("Archive water settlement requires an idle candidate revision.");
            capture.WaterStep = step();
        }

        // UC repair 37: revise the candidate from pristine heights, with at most one
        // unloaded cell's working grids admitted at a time. Only the file I/O runs off-thread.
        private async Task ReapplyArchivedCarvesAsync()
        {
            var world = Owner;
            var capture = archiveCapture;
            var requests = ShapeRequests;
            bool changed = ReapplyCarves(stitch: false) > 0;
            int count = capture.Side * capture.Side;

            void RequireCurrent()
            {
                if (this == null || world == null || capture != archiveCapture ||
                    !world.GenerationScheduler.IsCurrent(capture.Run))
                    throw new OperationCanceledException("The terrain re-cut revision was superseded.");
            }

            for (int i = 0; i < count; i++)
            {
                Coord cell = ArchiveCellAt(capture, i);
                Chunk chunk = byCell[cell];
                if (HasAttachedTerrain(chunk)) continue;

                var state = capture.Cells[cell].State;
                Bounds bounds = ChunkWorldBounds(chunk);
                float spacing = bounds.size.x / (state.RebuildEdges.resolution - 1);
                bool affected = WaterCarveRegistry.CountAffecting(world, bounds) > 0 ||
                    TerrainShapeApplier.Affects(requests, bounds, null, world.maxHeightMeters, spacing);
                if (!affected && !chunk.archiveCarveOrShape) continue;

                var sample = await capture.Archive.ReadHeightCellAsync(cell.x, cell.z, state, world.ProductMemory, pristine: true);
                using (sample.Memory)
                {
                    RequireCurrent();
                    ApplyCarvesToHeights(world, cell, sample.Heights, bounds, spacing, requests);
                    // Match TerrainData's height encoding for the settled surface and
                    // sculpt baseline. The archived pristine graph remains at float precision.
                    const float nativeHeightSteps = 32766f;
                    int resolution = sample.Heights.GetLength(0);
                    for (int z = 0; z < resolution; z++)
                    for (int x = 0; x < resolution; x++)
                        sample.Heights[z, x] = Mathf.Round(Mathf.Clamp01(sample.Heights[z, x]) * nativeHeightSteps) / nativeHeightSteps;
                    await capture.Archive.RewriteCellAsync(cell.x, cell.z, state, world.ProductMemory, grids =>
                    {
                        int bytes = Buffer.ByteLength(sample.Heights);
                        Buffer.BlockCopy(sample.Heights, 0, grids.Heights, 0, bytes);
                        Buffer.BlockCopy(sample.Heights, 0, grids.Applied, 0, bytes);
                        return true;
                    });
                    RequireCurrent();
                    if (!RiverChannelRegistry.UpdateArchiveGround(world, capture.Run, chunk.publicationOwner, sample.Heights))
                        throw new InvalidOperationException("The re-cut terrain no longer owns its archived ground queries.");
                }
                chunk.archiveCarveOrShape = affected;
                changed = true;
            }

            if (!changed) return;
            // Each shared sample has one coordinate owner even when either side is unloaded.
            for (int i = 0; i < count; i++)
            {
                Coord cell = ArchiveCellAt(capture, i);
                WeldAcceptedChunk(byCell[cell], includeHidden: true);
                await WeldArchivedCellAsync(cell, capture.Cells[cell].State, capture.Archive, world.ProductMemory);
                RequireCurrent();
            }
            for (int i = 0; i < count; i++) StitchOne(ArchiveCellAt(capture, i));
        }

        private bool PumpArchiveWaterStep(UniverseCreatorObject world)
        {
            var capture = archiveCapture;
            if (capture?.WaterStep == null) return true;
            if (!capture.WaterStep.IsCompleted) return false;

            var completed = capture.WaterStep;
            capture.WaterStep = null;
            try
            {
                completed.GetAwaiter().GetResult();
                return true;
            }
            catch (Exception error)
            {
                world.GenerationScheduler.Cancel(capture.Run);
                RetireArchiveCapture();
                FailBakeInputCapture(world, "Terrain archive water settlement failed: " + error.Message, error);
                return false;
            }
        }

        // UC repair 37: initial capture predates water placement. Save the changed
        // native surface after the water and bake callbacks have run. The pristine
        // graph and the unchanged layers, trees and details remain in the same cell.
        private void MarkArchiveSurfaceChanged(Chunk chunk)
        {
            var capture = archiveCapture;
            if (capture == null || capture.SettledBytes != 0 || !capture.Run.Equals(chunk.publicationRun) ||
                capture.NextSeamCell != capture.Side * capture.Side ||
                !capture.Cells.ContainsKey(chunk.cell) || !capture.SurfaceRefreshPending.Add(chunk.cell)) return;
            capture.SurfaceRefreshQueue.Enqueue(chunk.cell);
        }

        private bool PumpArchiveSurfaceRefresh(UniverseCreatorObject world)
        {
            var capture = archiveCapture;
            if (capture.SettledBytes != 0) return true;
            try
            {
                if (readinessFailure != null)
                {
                    world.GenerationScheduler.Cancel(capture.Run);
                    RetireArchiveCapture();
                    FailBakeInputCapture(world, readinessFailure);
                    return false;
                }
                if (capture.SurfaceWrite != null)
                {
                    if (!capture.SurfaceWrite.IsCompleted) return false;
                    var completed = capture.SurfaceWrite;
                    capture.SurfaceWrite = null;
                    completed.GetAwaiter().GetResult();
                }
                bool publicationPrepared = capture.PreparePublication != null;
                if (publicationPrepared)
                {
                    if (!capture.PreparePublication.IsCompleted) return false;
                    var completed = capture.PreparePublication;
                    capture.PreparePublication = null;
                    completed.GetAwaiter().GetResult();
                }
                if (capture.SurfaceRefreshQueue.Count == 0)
                {
                    if (!publicationPrepared)
                    {
                        capture.PreparePublication = Task.Run(capture.Archive.PreparePublication);
                        return false;
                    }
                    // UC repair 37: callbacks can supersede a rebuild. Publish only the
                    // current revision, and only after draining every late surface change.
                    if (!world.GenerationScheduler.TryPublish(capture.Run,
                        () => capture.SettledBytes = capture.Archive.CompletePublication())) return false;
                    AcceptArchiveRevision(capture);
                    return true;
                }

                Coord cell = capture.SurfaceRefreshQueue.Dequeue();
                capture.SurfaceRefreshPending.Remove(cell);
                if (!byCell.TryGetValue(cell, out var chunk) || chunk.data == null || chunk.appliedHeights == null ||
                    !capture.Run.Equals(chunk.publicationRun))
                    throw new InvalidOperationException("The settled native surface is missing at " + cell + ".");

                capture.SurfaceWrite = RefreshArchivedSurfaceAsync(world, chunk, capture);
                return false;
            }
            catch (Exception error)
            {
                world.GenerationScheduler.Cancel(capture.Run);
                RetireArchiveCapture();
                FailBakeInputCapture(world, "Terrain archive surface refresh failed: " + error.Message, error);
                return false;
            }
        }

        private static async Task<bool> RefreshArchivedSurfaceAsync(UniverseCreatorObject world, Chunk chunk,
            TerrainArchiveCapture capture)
        {
            TerrainData data = chunk.data;
            int height = data.heightmapResolution, holes = data.holesResolution;
            using var snapshot = world.ProductMemory.Reserve(128L + 2L * height * height * sizeof(float) + (long)holes * holes);
            float[,] native = data.GetHeights(0, 0, height, height);
            bool[,] openings = data.GetHoles(0, 0, holes, holes);
            float[,] applied = (float[,])chunk.appliedHeights.Clone();
            Coord cell = chunk.cell;
            return await capture.Archive.RewriteCellAsync(cell.x, cell.z, capture.Cells[cell].State,
                world.ProductMemory, grids =>
                {
                    Buffer.BlockCopy(native, 0, grids.Heights, 0, Buffer.ByteLength(grids.Heights));
                    Buffer.BlockCopy(openings, 0, grids.Holes, 0, Buffer.ByteLength(grids.Holes));
                    grids.Applied = applied;
                    return true;
                });
        }

        private static async Task RetireArchiveCaptureAsync(Task previous, TerrainArchiveCapture capture,
            Task<(UCTerrainDormantState State, ProductMemoryBudget.Lease Memory, long Bytes)> write)
        {
            if (write != null)
            {
                try { (await write).Memory.Dispose(); }
                catch (Exception error) { Debug.LogWarning("Universe Creator: retiring terrain archive write failed: " + error.Message); }
            }
            if (capture.SeamWrite != null)
            {
                try { await capture.SeamWrite; }
                catch (Exception error) { Debug.LogWarning("Universe Creator: retiring terrain archive seam write failed: " + error.Message); }
            }
            if (capture.SurfaceWrite != null)
            {
                try { await capture.SurfaceWrite; }
                catch (Exception error) { Debug.LogWarning("Universe Creator: retiring terrain archive surface refresh failed: " + error.Message); }
            }
            if (capture.WaterStep != null)
            {
                try { await capture.WaterStep; }
                catch (OperationCanceledException) { /* The archive reader observed revision retirement. */ }
                catch (Exception error) { Debug.LogWarning("Universe Creator: retiring terrain archive water settlement failed: " + error.Message); }
            }
            if (capture.PreparePublication != null)
            {
                try { await capture.PreparePublication; }
                catch (Exception error) { Debug.LogWarning("Universe Creator: retiring terrain archive manifest failed: " + error.Message); }
            }
            if (capture.SettledBytes == 0)
            {
                foreach (var cell in capture.Cells.Values) cell.Memory.Dispose();
                if (capture.SceneRevision.Holders != null) UnityEngine.Object.DestroyImmediate(capture.SceneRevision.Holders);
            }
            await previous;
            if (capture.SettledBytes != 0) return; // The scene owns the published metadata and files.
            // Limit deletion to the abandoned revision and leave published revisions intact.
            try { await Task.Run(capture.Archive.Discard); }
            catch (Exception error) { Debug.LogError("Universe Creator: retiring terrain archive files failed: " + error.Message); }
        }

        // UC repair 37: queue one detached restore through the normal commit budget. The
        // archive coordinator retains the source and can retry a refusal on a later pump.
        internal bool TryQueueArchivedTerrainRestore(Coord cell, UCTerrainDormantState state, UCTerrainRebuildArchive archive)
        {
            var world = Owner;
            if (world == null || state == null || archive == null || residencyChunk != null || archiveRestoreRead != null ||
                (archiveRestoreRetirement != null && !archiveRestoreRetirement.IsCompleted) ||
                !byCell.TryGetValue(cell, out var chunk) || !IsLiveCell(world, chunk) || chunk.terrain == null ||
                chunk.terrain.terrainData != null || chunk.data != null || chunk.commit != null ||
                chunk.inFlight || chunk.publicationInProgress) return false;

            archiveRestoreRetirement = null;
            archiveRestoreRead = archive.ReadCellAsync(cell.x, cell.z, state, world.ProductMemory);
            residencyChunk = chunk;
            chunk.residencyCommit = RestoreArchivedTerrain(world, chunk, cell, chunk.runId, state, archiveRestoreRead).GetEnumerator();
            return true;
        }

        private IEnumerable<ChunkCommitStep> RestoreArchivedTerrain(UniverseCreatorObject world, Chunk chunk,
            Coord cell, int runId, UCTerrainDormantState state, Task<(UCTerrainDormantState.RebuildGrids Grids,
                ProductMemoryBudget.Lease GridMemory, ProductMemoryBudget.Lease BaselineMemory)> read)
        {
            // The pump only enters this iterator once the background read completes.
            archiveRestoreRead = null;
            var decoded = read.GetAwaiter().GetResult();
            TerrainData restored = null;
            ProductMemoryBudget.Lease native = null, upload = null, baselines = decoded.BaselineMemory;
            bool CanPublish() => Owner == world && state != null && chunk.go != null && chunk.terrain != null &&
                chunk.terrain.terrainData == null && chunk.data == null && chunk.cell == cell && chunk.runId == runId &&
                chunk.commit == null && !chunk.inFlight && !chunk.publicationInProgress && IsLiveCell(world, chunk);
            try
            {
                if (!CanPublish()) yield break;
                ReleaseFarTerrain(chunk);
                native = world.ProductMemory.Reserve(0, checked(state.RebuildGridReadBytes * 2));
                upload = world.ProductMemory.Reserve(state.UploadScratchBytes);
                restored = new TerrainData { name = "UC Terrain " + cell };
                foreach (var step in state.RestoreRebuildStages(restored, decoded.Grids))
                {
                    yield return step;
                    if (!CanPublish()) yield break;
                }

                chunk.terrain.terrainData = restored;
                if (chunk.readinessCollider == null) chunk.readinessCollider = chunk.go.GetComponent<TerrainCollider>();
                if (chunk.readinessCollider != null) chunk.readinessCollider.terrainData = restored;
                chunk.data = restored; chunk.resolution = restored.heightmapResolution; chunk.ownsCommittedData = true;
                chunk.committedNativeMemory = native; native = null; restored = null;
                chunk.restoredAcceptedData = chunk.data;
                chunk.appliedHeights = decoded.Grids.Applied;
                chunk.graphHeights = decoded.Grids.Pristine;
                chunk.flatHeightsMemory?.Dispose();
                chunk.committedPristineMemory?.Dispose(); chunk.committedPristineMemory = null;
                chunk.flatHeightsMemory = baselines; baselines = null;
                SeamWelder.Capture(chunk.appliedHeights, chunk.edges);
                chunk.applied = true; chunk.residencyFailure = null;
                if (chunk.resident && IsCellInLoadedWindow(world, chunk))
                {
                    TerrainBuilder.EnsureRenderable(chunk.terrain, world);
                    RevealAcceptedChunk(world, chunk); // Link the restored surface and its neighbours without welding archived heights again.
                    ApplyDensity(world, chunk);
                }
                readinessRefreshPending = true; regionDemandChanged = true;
                yield return new ChunkCommitStep(ChunkCommitStage.PublishContent);
            }
            finally
            {
                if (restored != null) { DestroyCommitData(restored, native); native = null; }
                native?.Dispose(); upload?.Dispose(); baselines?.Dispose(); decoded.GridMemory.Dispose();
            }
        }
#endif

        private bool PumpTerrainResidency(UniverseCreatorObject world)
        {
            if (world == null || !built || CommitBudgetSpent(world)) return false;
            if (lastDormantBudget != world.dormantTerrainBudgetMiB)
            { lastDormantBudget = world.dormantTerrainBudgetMiB; dormantEpoch++; }
#if UNITY_EDITOR
            if (residencyChunk == null) QueueSceneTerrainRestore();
#endif
            if (residencyChunk == null)
            {
                long headroom = world.ProductMemory.LimitBytes - world.ProductMemory.ManagedBytes - world.ProductMemory.NativeBytes;
                // Resident restoration has precedence over background retirement, even while dependent work waits.
                foreach (var chunk in pool)
                {
                    if (chunk.residencyFailure != null && headroom > chunk.residencyFailureHeadroom)
                        chunk.residencyFailure = null; // UC-T09-04: release by any shared-budget owner permits one fresh admission.
                    if (HasDormantTerrain(chunk) && (IsCellInLoadedWindow(world, chunk) || !Application.isPlaying || !world.retireDormantTerrain) &&
                        chunk.residencyFailure == null && chunk.go != null && chunk.terrain != null)
                    { residencyChunk = chunk; chunk.residencyCommit = RestoreDormantTerrain(world, chunk).GetEnumerator(); break; }
                }
            }
            if (residencyChunk != null)
            {
#if UNITY_EDITOR
                if (archiveRestoreRead != null && !archiveRestoreRead.IsCompleted) return false;
#endif
                Chunk chunk = residencyChunk; bool changed = false;
                try
                {
                    while (!CommitBudgetSpent(world))
                    {
                        double started = Time.realtimeSinceStartupAsDouble;
                        if (!chunk.residencyCommit.MoveNext()) { DisposeResidencyCommit(); break; }
                        RecordCommitStep(world, chunk.residencyCommit.Current, started); changed = true;
                    }
                    return changed;
                }
                catch (Exception error)
                {
                    chunk.residencyFailure = error.Message;
                    TerrainResidencyDiagnostic = "Cell " + chunk.cell + " restoration is pending: " + error.Message;
                    DisposeResidencyCommit();
                    chunk.residencyFailureHeadroom = world.ProductMemory.LimitBytes - world.ProductMemory.ManagedBytes - world.ProductMemory.NativeBytes;
                    return changed; // Payload survives; the refusal is observable, never treated as ready ground.
                }
            }
            if (!Application.isPlaying || !world.retireDormantTerrain || !DependenciesSettled(world)) return false;
            foreach (var chunk in pool)
            {
                if (chunk.resident || chunk.residencyAttemptEpoch == dormantEpoch || !chunk.ownsCommittedData || chunk.data == null ||
                    chunk.terrain == null || chunk.terrain.terrainData != chunk.data || chunk.inFlight || chunk.commit != null ||
                    chunk.publicationInProgress || HasDormantTerrain(chunk)) continue; // UC-T09-04: an ineligible first holder cannot starve later retirement.
                double started = Time.realtimeSinceStartupAsDouble;
                bool retired = TryRetireDormantTerrain(world, chunk);
                // One native capture per pump; its indivisible getters are reported without pretending the soft budget preempts them.
                RecordCommitStep(world, new ChunkCommitStep(ChunkCommitStage.PrepareHeights), started);
                return retired;
            }
            return false;
        }

        private void DisposeResidencyCommit()
        {
#if UNITY_EDITOR
            var read = archiveRestoreRead;
            archiveRestoreRead = null;
            if (read != null)
            {
                // A cancelled upload must still return reservations owned by an in-flight read.
                // Keep the single read slot occupied until a cancelled decode returns its leases.
                archiveRestoreRetirement = read.ContinueWith(completed =>
                {
                    if (completed.Status == TaskStatus.RanToCompletion)
                    {
                        completed.Result.GridMemory.Dispose();
                        completed.Result.BaselineMemory.Dispose();
                    }
                    else _ = completed.Exception;
                }, System.Threading.CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
            }
#endif
            if (residencyChunk == null) return;
            var commit = residencyChunk.residencyCommit; residencyChunk.residencyCommit = null; residencyChunk = null;
            commit?.Dispose();
        }

        private void ReleaseDormantPayload(Chunk chunk)
        {
            ReleaseFarTerrain(chunk); // UC-T09-04: pending/visible displays release before the serialized source is cleared.
            if (chunk.dormantMemory != null) { dormantTerrainBytes -= chunk.dormantBytes; dormantTerrainCount--; }
            chunk.dormantMemory?.Dispose(); chunk.dormantMemory = null; chunk.dormantBytes = 0;
            UCTerrainDormantState.DestroyState(chunk.dormantTerrain); chunk.dormantTerrain = null;
            dormantEpoch++; // Budget released: previously refused cells can attempt one new admission.
        }

        private void RestoreDormantBeforeDisable()
        {
            DisposeResidencyCommit();
            var world = Owner;
            if (world == null) return;
            foreach (var chunk in pool)
            {
                if (!HasDormantTerrain(chunk)) continue;
                try { foreach (var step in RestoreDormantTerrain(world, chunk)) { } }
                catch (Exception error)
                {
                    // The component's serialized flat arrays remain the recovery authority if native allocation cannot fit.
                    TerrainResidencyDiagnostic = "Dormant cell " + chunk.cell + " remains serialized for recovery: " + error.Message;
                }
            }
        }
    }
}
