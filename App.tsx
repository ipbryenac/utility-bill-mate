import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { BookOpen, Building, Calculator, Database } from "lucide-react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { openExpoDatabaseAdapter } from "./src/db/expoDb";
import { parseAndValidateBackup } from "./src/db/backupFormat";
import { BillingRepository } from "./src/db/repository";
import {
  createDraftForMonth,
  findNextUnsavedMonth,
  findPreviousSavedCycle,
  findSavedCycle,
} from "./src/engine/networkMapper";
import type { BillingCalculationResult, UtilityType } from "./src/engine/types";
import { BackupScreen } from "./src/screens/BackupScreen";
import { BuildingsScreen } from "./src/screens/BuildingsScreen";
import { ComputeScreen } from "./src/screens/ComputeScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import {
  captureAndCompressMeterPhoto,
  exportBackupWithPhotos,
  getMeterPhotoStats,
  pickBackupJsonContent,
  pruneOldMeterPhotos,
  resolveMeterPhotoUri,
  restoreBackupPhotos,
  shareBackupJsonFile,
} from "./src/services/mediaStorage";
import { COLORS, RADIUS, SPACING } from "./src/theme";
import type {
  BillingCycleDraft,
  BuildingWorkspace,
  MeterDraftEntry,
  SavedBillingCycleRecord,
  UnitBillSnapshotRecord,
} from "./src/types/app";

type AppTab = "compute" | "buildings" | "history" | "backup";

type TabIcon = React.ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

function getCurrentMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export default function App() {
  const [repo, setRepo] = useState<BillingRepository | null>(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>("compute");
  const [workspaces, setWorkspaces] = useState<BuildingWorkspace[]>([]);
  const [cycles, setCycles] = useState<SavedBillingCycleRecord[]>([]);
  const [snapshots, setSnapshots] = useState<UnitBillSnapshotRecord[]>([]);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>("");
  const [draft, setDraft] = useState<BillingCycleDraft | null>(null);
  const [photoStats, setPhotoStats] = useState<{
    count: number;
    totalBytes: number;
  }>({
    count: 0,
    totalBytes: 0,
  });

  const refreshPhotoStats = useCallback(() => {
    try {
      setPhotoStats(getMeterPhotoStats());
    } catch {
      setPhotoStats({ count: 0, totalBytes: 0 });
    }
  }, []);

  const syncDraftWithWorkspace = useCallback(
    (
      nextWorkspaces: BuildingWorkspace[],
      buildingId: string,
      utilityType: UtilityType,
      billingMonth: string,
      preserveUserInputs: boolean,
      nextCycles?: SavedBillingCycleRecord[],
    ) => {
      const ws =
        nextWorkspaces.find((w) => w.building.id === buildingId) ??
        nextWorkspaces[0];
      if (!ws) {
        setDraft(null);
        return;
      }

      const fresh = createDraftForMonth(
        ws,
        utilityType,
        billingMonth,
        nextCycles ?? cycles,
      );
      if (!preserveUserInputs) {
        setDraft(fresh);
        return;
      }

      setDraft((prev) => {
        if (
          !prev ||
          prev.buildingId !== ws.building.id ||
          prev.utilityType !== utilityType
        ) {
          return fresh;
        }
        const mergedZoneDrafts: Record<string, MeterDraftEntry> = {};
        for (const [zId, baseEntry] of Object.entries(fresh.zoneDrafts)) {
          const old = prev.zoneDrafts[zId];
          mergedZoneDrafts[zId] = old
            ? {
                ...baseEntry,
                currentReading: old.currentReading,
                previousReading:
                  old.previousReading || baseEntry.previousReading,
                photoUri: old.photoUri,
              }
            : baseEntry;
        }
        const mergedUnitDrafts: Record<string, MeterDraftEntry> = {};
        for (const [uId, baseEntry] of Object.entries(fresh.unitDrafts)) {
          const old = prev.unitDrafts[uId];
          mergedUnitDrafts[uId] = old
            ? {
                ...baseEntry,
                currentReading: old.currentReading,
                previousReading:
                  old.previousReading || baseEntry.previousReading,
                fixedAmount: old.fixedAmount || baseEntry.fixedAmount,
                photoUri: old.photoUri,
              }
            : baseEntry;
        }
        return {
          ...prev,
          zoneDrafts: mergedZoneDrafts,
          unitDrafts: mergedUnitDrafts,
          excludedUnitIds: prev.excludedUnitIds,
        };
      });
    },
    [cycles],
  );

  const reloadData = useCallback(
    async (
      activeRepo: BillingRepository,
      opts?: {
        targetBuildingId?: string;
        targetUtility?: UtilityType;
        targetMonth?: string;
        preserveInputs?: boolean;
      },
    ) => {
      const [wsList, cycleList, snapList] = await Promise.all([
        activeRepo.listWorkspaces(),
        activeRepo.listBillingCycles(),
        activeRepo.listAllSnapshots(),
      ]);

      setWorkspaces(wsList);
      setCycles(cycleList);
      setSnapshots(snapList);
      refreshPhotoStats();

      const nextBldgId =
        opts?.targetBuildingId &&
        wsList.some((w) => w.building.id === opts.targetBuildingId)
          ? opts.targetBuildingId
          : selectedBuildingId &&
              wsList.some((w) => w.building.id === selectedBuildingId)
            ? selectedBuildingId
            : (wsList[0]?.building.id ?? "");

      setSelectedBuildingId(nextBldgId);

      const util = opts?.targetUtility ?? draft?.utilityType ?? "electric";
      const preserve = opts?.preserveInputs ?? true;
      const month =
        opts?.targetMonth ??
        (preserve
          ? (draft?.billingMonth ?? getCurrentMonthString())
          : findNextUnsavedMonth(
              cycleList,
              nextBldgId,
              util,
              getCurrentMonthString(),
            ));
      syncDraftWithWorkspace(
        wsList,
        nextBldgId,
        util,
        month,
        preserve,
        cycleList,
      );
    },
    [
      draft?.billingMonth,
      draft?.utilityType,
      refreshPhotoStats,
      selectedBuildingId,
      syncDraftWithWorkspace,
    ],
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const adapter = await openExpoDatabaseAdapter();
        const instance = new BillingRepository(adapter);
        // Seed the built-in November 2026 dataset on a fresh install so the app
        // is usable immediately. Existing data is never overwritten.
        await instance.init(true);
        if (!mounted) return;
        setRepo(instance);

        const [wsList, cycleList, snapList] = await Promise.all([
          instance.listWorkspaces(),
          instance.listBillingCycles(),
          instance.listAllSnapshots(),
        ]);
        if (!mounted) return;
        setWorkspaces(wsList);
        setCycles(cycleList);
        setSnapshots(snapList);
        refreshPhotoStats();

        const firstId = wsList[0]?.building.id ?? "";
        setSelectedBuildingId(firstId);
        if (wsList[0]) {
          const landingMonth = findNextUnsavedMonth(
            cycleList,
            firstId,
            "electric",
            getCurrentMonthString(),
          );
          setDraft(
            createDraftForMonth(
              wsList[0],
              "electric",
              landingMonth,
              cycleList,
            ),
          );
        }
      } catch (err) {
        if (mounted) {
          setInitError(
            err instanceof Error
              ? err.message
              : "Failed to initialize database.",
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [refreshPhotoStats]);

  const handleSelectBuilding = (buildingId: string) => {
    setSelectedBuildingId(buildingId);
    const util = draft?.utilityType ?? "electric";
    const landingMonth = findNextUnsavedMonth(
      cycles,
      buildingId,
      util,
      getCurrentMonthString(),
    );
    syncDraftWithWorkspace(workspaces, buildingId, util, landingMonth, false);
  };

  const handleSelectUtility = (utilityType: UtilityType) => {
    const isBlankUnsavedDraft =
      !draft ||
      (!findSavedCycle(
        cycles,
        selectedBuildingId,
        draft.utilityType,
        draft.billingMonth,
      ) &&
        draft.mainBillAmount.trim() === "" &&
        draft.mainTotalUsage.trim() === "");
    const month = isBlankUnsavedDraft
      ? findNextUnsavedMonth(
          cycles,
          selectedBuildingId,
          utilityType,
          getCurrentMonthString(),
        )
      : draft.billingMonth;
    syncDraftWithWorkspace(
      workspaces,
      selectedBuildingId,
      utilityType,
      month,
      false,
    );
  };

  const handleCaptureMeterPhoto = async (
    target: { kind: "zone" | "unit"; id: string },
    source: "camera" | "gallery",
  ) => {
    try {
      const relativePath = await captureAndCompressMeterPhoto(
        source,
        `${target.kind}-${target.id}`,
      );
      if (!relativePath) return;
      refreshPhotoStats();

      setDraft((prev) => {
        if (!prev) return prev;
        if (target.kind === "zone") {
          const cur = prev.zoneDrafts[target.id] ?? {
            previousReading: "",
            currentReading: "",
            fixedAmount: "",
            photoUri: null,
          };
          return {
            ...prev,
            zoneDrafts: {
              ...prev.zoneDrafts,
              [target.id]: { ...cur, photoUri: relativePath },
            },
          };
        }
        const cur = prev.unitDrafts[target.id] ?? {
          previousReading: "",
          currentReading: "",
          fixedAmount: "",
          photoUri: null,
        };
        return {
          ...prev,
          unitDrafts: {
            ...prev.unitDrafts,
            [target.id]: { ...cur, photoUri: relativePath },
          },
        };
      });
    } catch (err) {
      Alert.alert(
        "Photo Error",
        err instanceof Error ? err.message : "Unable to capture photo.",
      );
    }
  };

  const handleSaveCycle = async (
    currentDraft: BillingCycleDraft,
    result: BillingCalculationResult,
  ) => {
    if (!repo) return;
    const ws = workspaces.find(
      (w) => w.building.id === currentDraft.buildingId,
    );
    if (!ws) return;
    await repo.saveBillingCycle({
      buildingName: ws.building.name,
      draft: currentDraft,
      result,
    });
    await reloadData(repo, {
      targetBuildingId: currentDraft.buildingId,
      targetUtility: currentDraft.utilityType,
      targetMonth: currentDraft.billingMonth,
      preserveInputs: false,
    });
  };

  if (loading) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading Utility Bill-Mate...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (initError || !repo) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.centered}>
          <Text style={styles.errorTitle}>Startup Error</Text>
          <Text style={styles.errorText}>
            {initError ?? "Database unavailable."}
          </Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
        <StatusBar style="dark" />
        <View style={styles.appHeader}>
          <Text style={styles.brandTitle}>Utility Bill-Mate</Text>
        </View>

        <KeyboardAvoidingView
          style={styles.body}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {activeTab === "compute" && draft ? (
            <ComputeScreen
              workspaces={workspaces}
              selectedBuildingId={selectedBuildingId}
              draft={draft}
              isSavedMonth={Boolean(
                findSavedCycle(
                  cycles,
                  selectedBuildingId,
                  draft.utilityType,
                  draft.billingMonth,
                ),
              )}
              previousCycle={
                findPreviousSavedCycle(
                  cycles,
                  selectedBuildingId,
                  draft.utilityType,
                  draft.billingMonth,
                ) ?? null
              }
              savedCycles={cycles}
              onSelectBuilding={handleSelectBuilding}
              onSelectUtility={handleSelectUtility}
              onChangeMonth={(nextMonth) =>
                syncDraftWithWorkspace(
                  workspaces,
                  selectedBuildingId,
                  draft.utilityType,
                  nextMonth,
                  false,
                  cycles,
                )
              }
              onPatchDraft={(patch) =>
                setDraft((prev) => (prev ? { ...prev, ...patch } : prev))
              }
              onPatchZoneDraft={(zoneId, patch) =>
                setDraft((prev) => {
                  if (!prev) return prev;
                  const cur = prev.zoneDrafts[zoneId] ?? {
                    previousReading: "",
                    currentReading: "",
                    fixedAmount: "",
                    photoUri: null,
                  };
                  return {
                    ...prev,
                    zoneDrafts: {
                      ...prev.zoneDrafts,
                      [zoneId]: { ...cur, ...patch },
                    },
                  };
                })
              }
              onPatchUnitDraft={(unitId, patch) =>
                setDraft((prev) => {
                  if (!prev) return prev;
                  const cur = prev.unitDrafts[unitId] ?? {
                    previousReading: "",
                    currentReading: "",
                    fixedAmount: "",
                    photoUri: null,
                  };
                  return {
                    ...prev,
                    unitDrafts: {
                      ...prev.unitDrafts,
                      [unitId]: { ...cur, ...patch },
                    },
                  };
                })
              }
              onCaptureMeterPhoto={handleCaptureMeterPhoto}
              onSaveCycle={handleSaveCycle}
              onGoToBuildings={() => setActiveTab("buildings")}
              resolvePhotoUri={resolveMeterPhotoUri}
            />
          ) : null}

          {activeTab === "compute" && !draft ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateTitle}>No buildings yet</Text>
              <Text style={styles.emptyStateText}>
                Add a building to set up rooms, meters, and start computing
                monthly bills.
              </Text>
              <TouchableOpacity
                style={styles.emptyStateButton}
                onPress={() => setActiveTab("buildings")}
                accessibilityRole="button"
                accessibilityLabel="Add your first building"
              >
                <Text style={styles.emptyStateButtonText}>
                  Add Your First Building
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.emptyStateLink}
                onPress={() => setActiveTab("backup")}
                accessibilityRole="button"
                accessibilityLabel="Restore default data from Backup"
              >
                <Text style={styles.emptyStateLinkText}>
                  Or restore the default data from Backup
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {activeTab === "buildings" ? (
            <BuildingsScreen
              workspaces={workspaces}
              selectedBuildingId={selectedBuildingId}
              onSelectBuilding={handleSelectBuilding}
              onCreateBuilding={async (name, address) => {
                const newId = await repo.createBuilding(name, address);
                await reloadData(repo, {
                  targetBuildingId: newId,
                  preserveInputs: false,
                });
              }}
              onDeleteBuilding={async (id) => {
                await repo.deleteBuilding(id);
                await reloadData(repo, { preserveInputs: false });
              }}
              onAddUnit={async (params) => {
                await repo.addUnit(params);
                await reloadData(repo, { preserveInputs: true });
              }}
              onUpdateUnit={async (unit) => {
                await repo.updateUnit(unit);
                await reloadData(repo, { preserveInputs: true });
              }}
              onDeleteUnit={async (unitId) => {
                await repo.deleteUnit(unitId);
                await reloadData(repo, { preserveInputs: true });
              }}
              onUpdateUnitConfig={async (cfg) => {
                await repo.updateUnitUtilityConfig(cfg);
                await reloadData(repo, { preserveInputs: true });
              }}
              onAddZone={async (params) => {
                await repo.addZone(params);
                await reloadData(repo, { preserveInputs: true });
              }}
              onUpdateZone={async (zone) => {
                await repo.updateZone(zone);
                await reloadData(repo, { preserveInputs: true });
              }}
              onDeleteZone={async (zoneId) => {
                await repo.deleteZone(zoneId);
                await reloadData(repo, { preserveInputs: true });
              }}
              onUpdateSettings={async (settings) => {
                await repo.updateBuildingSettings(settings);
                await reloadData(repo, { preserveInputs: true });
              }}
            />
          ) : null}

          {activeTab === "history" ? (
            <HistoryScreen
              workspaces={workspaces}
              cycles={cycles}
              snapshots={snapshots}
              onTogglePayment={async (snapId, nextStatus) => {
                await repo.toggleSnapshotPayment(snapId, nextStatus);
                await reloadData(repo, { preserveInputs: true });
              }}
              onDeleteCycle={async (cycleId) => {
                await repo.deleteBillingCycle(cycleId);
                await reloadData(repo, { preserveInputs: true });
              }}
              resolvePhotoUri={resolveMeterPhotoUri}
            />
          ) : null}

          {activeTab === "backup" ? (
            <BackupScreen
              buildingCount={workspaces.length}
              cycleCount={cycles.length}
              photoStats={photoStats}
              onExportBackup={async () => {
                try {
                  const data = await repo.exportBackupData();
                  const json = await exportBackupWithPhotos(data);
                  await shareBackupJsonFile(json);
                } catch (err) {
                  Alert.alert(
                    "Backup Error",
                    err instanceof Error
                      ? err.message
                      : "Unable to export backup.",
                  );
                }
              }}
              onRestoreBackup={async () => {
                try {
                  const content = await pickBackupJsonContent();
                  if (!content) return;
                  const backup = parseAndValidateBackup(content);
                  const photoCount = backup.photos?.length ?? 0;
                  Alert.alert(
                    "Restore Backup?",
                    `This replaces all buildings, bills, and payment records on this phone with the selected backup file.${
                      photoCount > 0
                        ? ` It also restores ${photoCount} meter photo${
                            photoCount === 1 ? "" : "s"
                          }.`
                        : " The backup contains no meter photos."
                    } This cannot be undone.`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Restore",
                        style: "destructive",
                        onPress: async () => {
                          try {
                            await repo.restoreBackupData(backup);
                            const restoredPhotos = await restoreBackupPhotos(
                              backup.photos,
                            );
                            refreshPhotoStats();
                            await reloadData(repo, { preserveInputs: false });
                            Alert.alert(
                              "Restored",
                              restoredPhotos > 0
                                ? `Backup and ${restoredPhotos} meter photo${
                                    restoredPhotos === 1 ? "" : "s"
                                  } restored successfully.`
                                : "Backup restored successfully.",
                            );
                          } catch (err) {
                            Alert.alert(
                              "Restore Failed",
                              err instanceof Error
                                ? err.message
                                : "Invalid backup file.",
                            );
                          }
                        },
                      },
                    ],
                  );
                } catch (err) {
                  Alert.alert(
                    "Restore Failed",
                    err instanceof Error ? err.message : "Invalid backup file.",
                  );
                }
              }}
              onPruneOldPhotos={async (keepMonths) => {
                const count = pruneOldMeterPhotos(keepMonths);
                refreshPhotoStats();
                return count;
              }}
              onResetDemo={async () => {
                await repo.resetDemoData();
                await reloadData(repo, { preserveInputs: false });
              }}
            />
          ) : null}
        </KeyboardAvoidingView>

        <View style={styles.tabBar}>
          {(
            [
              ["compute", "Compute", Calculator],
              ["buildings", "Buildings", Building],
              ["history", "History", BookOpen],
              ["backup", "Backup", Database],
            ] as Array<[AppTab, string, TabIcon]>
          ).map(([tab, label, Icon]) => {
            const active = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setActiveTab(tab)}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
              >
                <Icon
                  size={19}
                  color={active ? COLORS.primaryDark : COLORS.textMuted}
                  strokeWidth={active ? 2.6 : 2}
                />
                <Text
                  style={[styles.tabLabel, active && styles.tabLabelActive]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.card },
  centered: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
  },
  loadingText: {
    marginTop: SPACING.md,
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.danger,
    marginBottom: 8,
  },
  errorText: { fontSize: 14, color: COLORS.text, textAlign: "center" },
  appHeader: {
    backgroundColor: COLORS.card,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandTitle: { fontSize: 18, fontWeight: "800", color: COLORS.primaryDark },
  body: { flex: 1, backgroundColor: COLORS.bg },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
  },
  emptyStateTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  emptyStateText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  emptyStateButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  emptyStateButtonText: {
    color: COLORS.white,
    fontWeight: "800",
    fontSize: 14,
  },
  emptyStateLink: { marginTop: SPACING.md, padding: SPACING.xs },
  emptyStateLinkText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 13,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 6,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  tabBtnActive: {},
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted,
    marginTop: 2,
  },
  tabLabelActive: { color: COLORS.primaryDark, fontWeight: "800" },
});
