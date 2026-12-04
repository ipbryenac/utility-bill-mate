import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type {
  RemainderSplitRule,
  UnitMeterMode,
  UtilityType,
  ZoneMeterMode,
} from '../engine/types';
import { COLORS, RADIUS, SPACING } from '../theme';
import type {
  BuildingUtilitySettingsRecord,
  BuildingWorkspace,
  UnitRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app';

interface BuildingsScreenProps {
  workspaces: BuildingWorkspace[];
  selectedBuildingId: string;
  onSelectBuilding: (id: string) => void;
  onCreateBuilding: (name: string, address: string) => Promise<void>;
  onDeleteBuilding: (id: string) => Promise<void>;
  onAddUnit: (params: {
    buildingId: string;
    name: string;
    tenantName?: string | null;
    occupancyStatus?: 'occupied' | 'vacant';
    monthlyRent?: number;
  }) => Promise<void>;
  onUpdateUnit: (unit: UnitRecord) => Promise<void>;
  onDeleteUnit: (unitId: string) => Promise<void>;
  onUpdateUnitConfig: (cfg: UnitUtilityConfigRecord) => Promise<void>;
  onAddZone: (params: {
    buildingId: string;
    utilityType: UtilityType;
    name: string;
    meterMode: ZoneMeterMode;
    remainderRule: RemainderSplitRule;
  }) => Promise<void>;
  onUpdateZone: (zone: UtilityZoneRecord) => Promise<void>;
  onDeleteZone: (zoneId: string) => Promise<void>;
  onUpdateSettings: (settings: BuildingUtilitySettingsRecord) => Promise<void>;
}

export function BuildingsScreen({
  workspaces,
  selectedBuildingId,
  onSelectBuilding,
  onCreateBuilding,
  onDeleteBuilding,
  onAddUnit,
  onUpdateUnit,
  onDeleteUnit,
  onUpdateUnitConfig,
  onAddZone,
  onUpdateZone,
  onDeleteZone,
  onUpdateSettings,
}: BuildingsScreenProps) {
  const workspace = workspaces.find((w) => w.building.id === selectedBuildingId) ?? workspaces[0];
  const [showAddBuilding, setShowAddBuilding] = useState(false);
  const [newBldgName, setNewBldgName] = useState('');
  const [newBldgAddr, setNewBldgAddr] = useState('');

  const [showAddUnit, setShowAddUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newTenantName, setNewTenantName] = useState('');
  const [newUnitRent, setNewUnitRent] = useState('');

  const [showAddZone, setShowAddZone] = useState(false);
  const [newZoneUtility, setNewZoneUtility] = useState<UtilityType>('electric');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneMode, setNewZoneMode] = useState<ZoneMeterMode>('submetered');
  const [newZoneRule, setNewZoneRule] = useState<RemainderSplitRule>('split_equal');

  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);

  const handleCreateBuilding = async () => {
    if (!newBldgName.trim()) {
      Alert.alert('Name Required', 'Enter a building name.');
      return;
    }
    await onCreateBuilding(newBldgName, newBldgAddr);
    setNewBldgName('');
    setNewBldgAddr('');
    setShowAddBuilding(false);
  };

  const handleCreateUnit = async () => {
    if (!workspace || !newUnitName.trim()) {
      Alert.alert('Room Name Required', 'Enter a room/unit label.');
      return;
    }
    await onAddUnit({
      buildingId: workspace.building.id,
      name: newUnitName,
      tenantName: newTenantName.trim() || null,
      occupancyStatus: newTenantName.trim() ? 'occupied' : 'vacant',
      monthlyRent: Number(newUnitRent) || 0,
    });
    setNewUnitName('');
    setNewTenantName('');
    setNewUnitRent('');
    setShowAddUnit(false);
  };

  const handleCreateZone = async () => {
    if (!workspace || !newZoneName.trim()) {
      Alert.alert('Zone Name Required', 'Enter a floor/zone name.');
      return;
    }
    await onAddZone({
      buildingId: workspace.building.id,
      utilityType: newZoneUtility,
      name: newZoneName,
      meterMode: newZoneMode,
      remainderRule: newZoneRule,
    });
    setNewZoneName('');
    setShowAddZone(false);
  };

  const editingUnit = workspace?.units.find((u) => u.id === editingUnitId) ?? null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      {/* Buildings strip */}
      <View style={styles.topRow}>
        <Text style={styles.pageTitle}>Buildings & Meters</Text>
        <TouchableOpacity style={styles.addBtn} onPress={() => setShowAddBuilding(true)}>
          <Text style={styles.addBtnText}>+ Building</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
        {workspaces.map((ws) => {
          const active = workspace && ws.building.id === workspace.building.id;
          return (
            <TouchableOpacity
              key={ws.building.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onSelectBuilding(ws.building.id)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {ws.building.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {workspace ? (
        <>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{workspace.building.name}</Text>
                {workspace.building.address ? (
                  <Text style={styles.cardSub}>{workspace.building.address}</Text>
                ) : null}
              </View>
              {workspaces.length > 1 ? (
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert(
                      'Delete Building',
                      `Delete "${workspace.building.name}" and its rooms? Saved bills for this building will also be removed.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => onDeleteBuilding(workspace.building.id),
                        },
                      ]
                    )
                  }
                >
                  <Text style={styles.dangerText}>Delete</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Default Water Deduction & Minimum Settings */}
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Default Water Landlady Share (₱):</Text>
              <TextInput
                style={styles.smallInput}
                keyboardType="decimal-pad"
                value={String(workspace.settings.water.defaultLandlordDeduction)}
                onChangeText={(txt) => {
                  const val = Number(txt) || 0;
                  onUpdateSettings({
                    ...workspace.settings.water,
                    defaultLandlordDeduction: val,
                  });
                }}
              />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Default Water Minimum Charge (₱):</Text>
              <TextInput
                style={styles.smallInput}
                keyboardType="decimal-pad"
                value={String(workspace.settings.water.defaultWaterMinimum)}
                onChangeText={(txt) => {
                  const val = Number(txt) || 0;
                  onUpdateSettings({
                    ...workspace.settings.water,
                    defaultWaterMinimum: val,
                  });
                }}
              />
            </View>
          </View>

          {/* Units Section */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Rooms & Tenants ({workspace.units.length})</Text>
            <TouchableOpacity style={styles.smallAddBtn} onPress={() => setShowAddUnit(true)}>
              <Text style={styles.smallAddText}>+ Add Room</Text>
            </TouchableOpacity>
          </View>

          {workspace.units.map((unit) => {
            const elecCfg = workspace.unitConfigs.electric[unit.id];
            const waterCfg = workspace.unitConfigs.water[unit.id];
            const isOccupied = unit.occupancyStatus === 'occupied';

            return (
              <View key={unit.id} style={styles.card}>
                <View style={styles.unitTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.unitTitle}>{unit.name}</Text>
                    <Text style={styles.unitSub}>
                      {unit.tenantName || 'No tenant'}
                      {unit.monthlyRent > 0 ? ` • Rent ₱${unit.monthlyRent}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.statusPill, isOccupied ? styles.statusOccupied : styles.statusVacant]}
                    onPress={() =>
                      onUpdateUnit({
                        ...unit,
                        occupancyStatus: isOccupied ? 'vacant' : 'occupied',
                      })
                    }
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        isOccupied ? styles.statusOccupiedText : styles.statusVacantText,
                      ]}
                    >
                      {isOccupied ? 'Occupied' : 'Vacant'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.metaGrid}>
                  <Text style={styles.metaLine}>
                    ⚡ Electric: {elecCfg?.meterMode ?? 'submetered'}
                    {elecCfg?.lastReading !== null && elecCfg?.lastReading !== undefined
                      ? ` (Last: ${elecCfg.lastReading})`
                      : ''}
                    {elecCfg?.sharesRemainder ? ' • Splits zone remainder' : ''}
                  </Text>
                  <Text style={styles.metaLine}>
                    💧 Water: {waterCfg?.meterMode ?? 'submetered'}
                    {waterCfg?.lastReading !== null && waterCfg?.lastReading !== undefined
                      ? ` (Last: ${waterCfg.lastReading})`
                      : ''}
                    {waterCfg?.sharesRemainder ? ' • Splits zone remainder' : ''}
                  </Text>
                </View>

                <View style={styles.unitActions}>
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => setEditingUnitId(unit.id)}
                  >
                    <Text style={styles.editBtnText}>Edit Room / Meter Setup</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert('Remove Room', `Delete ${unit.name}?`, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => onDeleteUnit(unit.id),
                        },
                      ])
                    }
                  >
                    <Text style={styles.dangerText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}

          {/* Zones Section */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Floor / Meter Zones</Text>
            <TouchableOpacity style={styles.smallAddBtn} onPress={() => setShowAddZone(true)}>
              <Text style={styles.smallAddText}>+ Add Zone</Text>
            </TouchableOpacity>
          </View>

          {(['electric', 'water'] as const).map((utility) =>
            workspace.zones[utility].map((zone) => (
              <View key={zone.id} style={styles.card}>
                <View style={styles.unitTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.unitTitle}>
                      {utility === 'electric' ? '⚡' : '💧'} {zone.name}
                    </Text>
                    <Text style={styles.unitSub}>
                      Mode: {zone.meterMode} • Remainder: {zone.remainderRule.replace('_', ' ')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() =>
                      onUpdateZone({
                        ...zone,
                        meterMode: zone.meterMode === 'submetered' ? 'absorber' : 'submetered',
                      })
                    }
                    style={styles.smallToggleBtn}
                  >
                    <Text style={styles.smallToggleText}>Switch Mode</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={{ marginTop: 8, alignSelf: 'flex-end' }}
                  onPress={() =>
                    Alert.alert('Delete Zone', `Remove zone "${zone.name}"? Rooms will stay intact.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => onDeleteZone(zone.id),
                      },
                    ])
                  }
                >
                  <Text style={styles.dangerText}>Delete Zone</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </>
      ) : null}

      {/* Add Building Modal */}
      <Modal visible={showAddBuilding} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>New Building</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Building Name (e.g. Annex Building)"
              value={newBldgName}
              onChangeText={setNewBldgName}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Notes / Address (optional)"
              value={newBldgAddr}
              onChangeText={setNewBldgAddr}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setShowAddBuilding(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveModalBtn} onPress={handleCreateBuilding}>
                <Text style={styles.saveModalText}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Unit Modal */}
      <Modal visible={showAddUnit} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Room / Unit</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Room Label (e.g. Room 3)"
              value={newUnitName}
              onChangeText={setNewUnitName}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Tenant Name (leave blank if vacant)"
              value={newTenantName}
              onChangeText={setNewTenantName}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Monthly Rent ₱ (optional)"
              keyboardType="decimal-pad"
              value={newUnitRent}
              onChangeText={setNewUnitRent}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setShowAddUnit(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveModalBtn} onPress={handleCreateUnit}>
                <Text style={styles.saveModalText}>Add Room</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Zone Modal */}
      <Modal visible={showAddZone} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Floor / Meter Zone</Text>
            <View style={styles.pillRow}>
              {(['electric', 'water'] as const).map((u) => (
                <TouchableOpacity
                  key={u}
                  style={[styles.pillChoice, newZoneUtility === u && styles.pillChoiceActive]}
                  onPress={() => setNewZoneUtility(u)}
                >
                  <Text>{u === 'electric' ? '⚡ Electric' : '💧 Water'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.modalInput}
              placeholder="Zone Name (e.g. 2nd Floor Meter)"
              value={newZoneName}
              onChangeText={setNewZoneName}
            />
            <Text style={styles.modalLabel}>Zone Meter Mode</Text>
            <View style={styles.pillRow}>
              {(['submetered', 'absorber'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.pillChoice, newZoneMode === m && styles.pillChoiceActive]}
                  onPress={() => setNewZoneMode(m)}
                >
                  <Text>{m === 'submetered' ? 'Has Floor Meter' : 'Absorber Group'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.modalLabel}>Remainder Split Inside Zone</Text>
            <View style={styles.pillRow}>
              {(
                [
                  ['split_equal', 'Equal'],
                  ['split_proportional', 'Proportional'],
                  ['landlord_absorbs', 'Landlord'],
                ] as Array<[RemainderSplitRule, string]>
              ).map(([r, label]) => (
                <TouchableOpacity
                  key={r}
                  style={[styles.pillChoice, newZoneRule === r && styles.pillChoiceActive]}
                  onPress={() => setNewZoneRule(r)}
                >
                  <Text>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setShowAddZone(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveModalBtn} onPress={handleCreateZone}>
                <Text style={styles.saveModalText}>Add Zone</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Unit Modal */}
      {editingUnit && workspace ? (
        <EditUnitModal
          unit={editingUnit}
          workspace={workspace}
          onClose={() => setEditingUnitId(null)}
          onSaveUnit={onUpdateUnit}
          onSaveConfig={onUpdateUnitConfig}
        />
      ) : null}
    </ScrollView>
  );
}

function EditUnitModal({
  unit,
  workspace,
  onClose,
  onSaveUnit,
  onSaveConfig,
}: {
  unit: UnitRecord;
  workspace: BuildingWorkspace;
  onClose: () => void;
  onSaveUnit: (u: UnitRecord) => Promise<void>;
  onSaveConfig: (cfg: UnitUtilityConfigRecord) => Promise<void>;
}) {
  const [name, setName] = useState(unit.name);
  const [tenantName, setTenantName] = useState(unit.tenantName ?? '');
  const [occupied, setOccupied] = useState(unit.occupancyStatus === 'occupied');
  const [rent, setRent] = useState(unit.monthlyRent > 0 ? String(unit.monthlyRent) : '');

  const elecDefault = workspace.unitConfigs.electric[unit.id];
  const waterDefault = workspace.unitConfigs.water[unit.id];

  const [elecMode, setElecMode] = useState<UnitMeterMode>(elecDefault?.meterMode ?? 'submetered');
  const [elecZone, setElecZone] = useState<string | null>(elecDefault?.zoneId ?? null);
  const [elecShares, setElecShares] = useState(elecDefault?.sharesRemainder ?? true);
  const [elecLast, setElecLast] = useState(
    elecDefault?.lastReading !== null && elecDefault?.lastReading !== undefined
      ? String(elecDefault.lastReading)
      : ''
  );

  const [waterMode, setWaterMode] = useState<UnitMeterMode>(waterDefault?.meterMode ?? 'submetered');
  const [waterZone, setWaterZone] = useState<string | null>(waterDefault?.zoneId ?? null);
  const [waterShares, setWaterShares] = useState(waterDefault?.sharesRemainder ?? true);
  const [waterLast, setWaterLast] = useState(
    waterDefault?.lastReading !== null && waterDefault?.lastReading !== undefined
      ? String(waterDefault.lastReading)
      : ''
  );

  const handleSave = async () => {
    await onSaveUnit({
      ...unit,
      name: name.trim() || unit.name,
      tenantName: tenantName.trim() || null,
      occupancyStatus: occupied ? 'occupied' : 'vacant',
      monthlyRent: Number(rent) || 0,
    });
    await onSaveConfig({
      unitId: unit.id,
      utilityType: 'electric',
      zoneId: elecZone,
      meterMode: elecMode,
      sharesRemainder: elecShares,
      fixedAmount: elecDefault?.fixedAmount ?? 0,
      lastReading: elecLast.trim() === '' ? null : Number(elecLast),
      lastPhotoUri: elecDefault?.lastPhotoUri ?? null,
    });
    await onSaveConfig({
      unitId: unit.id,
      utilityType: 'water',
      zoneId: waterZone,
      meterMode: waterMode,
      sharesRemainder: waterShares,
      fixedAmount: waterDefault?.fixedAmount ?? 0,
      lastReading: waterLast.trim() === '' ? null : Number(waterLast),
      lastPhotoUri: waterDefault?.lastPhotoUri ?? null,
    });
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <ScrollView style={styles.editModalScroll} contentContainerStyle={styles.modalCard}>
          <Text style={styles.modalTitle}>Edit {unit.name}</Text>

          <Text style={styles.modalLabel}>Room Label</Text>
          <TextInput style={styles.modalInput} value={name} onChangeText={setName} />

          <Text style={styles.modalLabel}>Tenant Name</Text>
          <TextInput
            style={styles.modalInput}
            placeholder="Tenant name"
            value={tenantName}
            onChangeText={setTenantName}
          />

          <Text style={styles.modalLabel}>Monthly Rent ₱ (optional)</Text>
          <TextInput
            style={styles.modalInput}
            keyboardType="decimal-pad"
            placeholder="0"
            value={rent}
            onChangeText={setRent}
          />

          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Currently Occupied</Text>
            <Switch value={occupied} onValueChange={setOccupied} />
          </View>

          <Text style={styles.subHeader}>⚡ Electric Setup</Text>
          <View style={styles.pillRow}>
            {(['submetered', 'absorber', 'fixed_amount', 'none'] as UnitMeterMode[]).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.pillChoice, elecMode === m && styles.pillChoiceActive]}
                onPress={() => setElecMode(m)}
              >
                <Text style={styles.pillText}>{m}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {workspace.zones.electric.length > 0 ? (
            <>
              <Text style={styles.modalLabel}>Electric Zone</Text>
              <View style={styles.pillRow}>
                <TouchableOpacity
                  style={[styles.pillChoice, elecZone === null && styles.pillChoiceActive]}
                  onPress={() => setElecZone(null)}
                >
                  <Text style={styles.pillText}>Main (Root)</Text>
                </TouchableOpacity>
                {workspace.zones.electric.map((z) => (
                  <TouchableOpacity
                    key={z.id}
                    style={[styles.pillChoice, elecZone === z.id && styles.pillChoiceActive]}
                    onPress={() => setElecZone(z.id)}
                  >
                    <Text style={styles.pillText}>{z.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Shares Hallway/Zone Remainder</Text>
            <Switch value={elecShares} onValueChange={setElecShares} />
          </View>
          {elecMode === 'submetered' ? (
            <>
              <Text style={styles.modalLabel}>Last Saved Electric Reading</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="decimal-pad"
                placeholder="e.g. 1699"
                value={elecLast}
                onChangeText={setElecLast}
              />
            </>
          ) : null}

          <Text style={styles.subHeader}>💧 Water Setup</Text>
          <View style={styles.pillRow}>
            {(['submetered', 'absorber', 'fixed_amount', 'none'] as UnitMeterMode[]).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.pillChoice, waterMode === m && styles.pillChoiceActive]}
                onPress={() => setWaterMode(m)}
              >
                <Text style={styles.pillText}>{m}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {workspace.zones.water.length > 0 ? (
            <>
              <Text style={styles.modalLabel}>Water Zone</Text>
              <View style={styles.pillRow}>
                <TouchableOpacity
                  style={[styles.pillChoice, waterZone === null && styles.pillChoiceActive]}
                  onPress={() => setWaterZone(null)}
                >
                  <Text style={styles.pillText}>Main (Root)</Text>
                </TouchableOpacity>
                {workspace.zones.water.map((z) => (
                  <TouchableOpacity
                    key={z.id}
                    style={[styles.pillChoice, waterZone === z.id && styles.pillChoiceActive]}
                    onPress={() => setWaterZone(z.id)}
                  >
                    <Text style={styles.pillText}>{z.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Shares Water Remainder</Text>
            <Switch value={waterShares} onValueChange={setWaterShares} />
          </View>
          {waterMode === 'submetered' ? (
            <>
              <Text style={styles.modalLabel}>Last Saved Water Reading</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="decimal-pad"
                placeholder="e.g. 120"
                value={waterLast}
                onChangeText={setWaterLast}
              />
            </>
          ) : null}

          <View style={styles.modalBtns}>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.saveModalBtn} onPress={handleSave}>
              <Text style={styles.saveModalText}>Save Changes</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.md, paddingBottom: 40 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  pageTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  addBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  addBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 13 },
  chipsRow: { marginBottom: SPACING.md },
  chip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    marginRight: SPACING.sm,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontWeight: '700', color: COLORS.textSecondary, fontSize: 13 },
  chipTextActive: { color: COLORS.white },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  cardSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  settingRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingLabel: { fontSize: 13, color: COLORS.textSecondary, flex: 1 },
  smallInput: {
    width: 90,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    textAlign: 'right',
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  smallAddBtn: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  smallAddText: { color: COLORS.primaryDark, fontWeight: '700', fontSize: 12 },
  unitTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  unitTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  unitSub: { fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  statusPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: RADIUS.pill },
  statusOccupied: { backgroundColor: COLORS.successSoft },
  statusVacant: { backgroundColor: COLORS.border },
  statusPillText: { fontSize: 12, fontWeight: '700' },
  statusOccupiedText: { color: COLORS.success },
  statusVacantText: { color: COLORS.vacantText },
  metaGrid: { marginTop: SPACING.sm, gap: 3 },
  metaLine: { fontSize: 12, color: COLORS.textSecondary },
  unitActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  editBtn: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  editBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  dangerText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  smallToggleBtn: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  smallToggleText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  editModalScroll: { maxHeight: '88%' },
  modalCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.md },
  modalLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 4 },
  subHeader: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  modalInput: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginBottom: SPACING.sm,
    fontSize: 14,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: SPACING.xs,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: SPACING.sm },
  pillChoice: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardMuted,
  },
  pillChoiceActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  pillText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  cancelText: { fontSize: 14, fontWeight: '700', color: COLORS.textMuted },
  saveModalBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  saveModalText: { color: COLORS.white, fontWeight: '700', fontSize: 14 },
});
