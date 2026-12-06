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
import { Droplets, Zap } from 'lucide-react-native';
import { AnimatedChevron } from '../components/AnimatedChevron';
import { COLORS, RADIUS, SPACING } from '../theme';
import { animateLayout } from '../utils/layoutAnimation';
import type {
  BuildingUtilitySettingsRecord,
  BuildingWorkspace,
  UnitRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app';

const MAX_VISIBLE_UNITS_PER_FLOOR = 4;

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

function normalizeFloorLabel(rawZoneName: string): string {
  return rawZoneName
    .replace(/\s*\(Absorber\)\s*/i, '')
    .replace(/\s*Meter\s*/i, '')
    .trim();
}

function getUnitFloorGroup(
  unit: UnitRecord,
  workspace: BuildingWorkspace
): { key: string; title: string } {
  const elecZoneId = workspace.unitConfigs.electric[unit.id]?.zoneId;
  const waterZoneId = workspace.unitConfigs.water[unit.id]?.zoneId;
  const zone =
    workspace.zones.electric.find((z) => z.id === elecZoneId) ??
    workspace.zones.water.find((z) => z.id === waterZoneId);
  if (zone) {
    const label = normalizeFloorLabel(zone.name);
    return { key: `floor:${label.toLowerCase()}`, title: label };
  }
  if (/upper/i.test(unit.name)) {
    return { key: 'floor:upper floor', title: 'Upper Floor' };
  }
  if (/bottom|ground|lower/i.test(unit.name)) {
    return { key: 'floor:bottom floor', title: 'Bottom Floor' };
  }
  return { key: 'floor:other', title: 'Other Units' };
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
  const [roomsExpanded, setRoomsExpanded] = useState(false);
  const [expandedFloorKeys, setExpandedFloorKeys] = useState<Record<string, boolean>>({});
  const [expandedOverflowKeys, setExpandedOverflowKeys] = useState<Record<string, boolean>>({});
  const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);
  const [zonesExpanded, setZonesExpanded] = useState(false);
  const [expandedZoneId, setExpandedZoneId] = useState<string | null>(null);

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

  const floorGroups = (() => {
    if (!workspace) return [];
    const map = new Map<string, { key: string; title: string; units: UnitRecord[] }>();
    for (const unit of workspace.units) {
      const grp = getUnitFloorGroup(unit, workspace);
      const existing = map.get(grp.key);
      if (existing) {
        existing.units.push(unit);
      } else {
        map.set(grp.key, { key: grp.key, title: grp.title, units: [unit] });
      }
    }
    return Array.from(map.values());
  })();

  const renderUnitCard = (unit: UnitRecord) => {
    if (!workspace) return null;
    const elecCfg = workspace.unitConfigs.electric[unit.id];
    const waterCfg = workspace.unitConfigs.water[unit.id];
    const isOccupied = unit.occupancyStatus === 'occupied';
    const isEnlarged = expandedUnitId === unit.id;

    const renderUnitsWithOverflow = (units: UnitRecord[], groupKey: string) => {
    const hasOverflow = units.length > MAX_VISIBLE_UNITS_PER_FLOOR;
    const isExpanded = Boolean(expandedOverflowKeys[groupKey]);
    const visibleUnits =
      hasOverflow && !isExpanded ? units.slice(0, MAX_VISIBLE_UNITS_PER_FLOOR) : units;
    const hiddenCount = units.length - MAX_VISIBLE_UNITS_PER_FLOOR;

    return (
      <>
        {visibleUnits.map((unit) => renderUnitCard(unit))}
        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedOverflowKeys((prev) => ({ ...prev, [groupKey]: !isExpanded }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} extra units`
                : `Show ${hiddenCount} more units`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} extra unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} more unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  return (
      <View key={unit.id} style={[styles.card, isEnlarged && styles.enlargedCard]}>
        <TouchableOpacity
          style={styles.unitTopRow}
          onPress={() => {
            animateLayout();
            setExpandedUnitId(isEnlarged ? null : unit.id);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${unit.name}, ${isOccupied ? 'occupied' : 'vacant'}`}
          accessibilityHint={isEnlarged ? 'Collapses room details' : 'Expands room details'}
          accessibilityState={{ expanded: isEnlarged }}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.unitTitle, isEnlarged && styles.enlargedTitle]}>{unit.name}</Text>
            <Text style={styles.unitSub}>
              {unit.tenantName || 'No tenant'}
              {unit.monthlyRent > 0 ? ` • Rent ₱${unit.monthlyRent}` : ''}
            </Text>
          </View>
          <View style={styles.rightCluster}>
            <View
              style={[
                styles.statusPill,
                isOccupied ? styles.statusOccupied : styles.statusVacant,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  isOccupied ? styles.statusOccupiedText : styles.statusVacantText,
                ]}
              >
                {isOccupied ? 'Occupied' : 'Vacant'}
              </Text>
            </View>
            <AnimatedChevron expanded={isEnlarged} size={16} />
          </View>
        </TouchableOpacity>

        {isEnlarged ? (
          <>
            <View style={styles.metaGrid}>
              <View style={styles.metaRow}>
                <Zap size={13} color={COLORS.electric} strokeWidth={2.4} />
                <Text style={styles.metaLine}>
                  Electric: {elecCfg?.meterMode ?? 'submetered'}
                  {elecCfg?.lastReading !== null && elecCfg?.lastReading !== undefined
                    ? ` (Last: ${elecCfg.lastReading})`
                    : ''}
                  {elecCfg?.sharesRemainder ? ' • Splits zone remainder' : ''}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Droplets size={13} color={COLORS.water} strokeWidth={2.4} />
                <Text style={styles.metaLine}>
                  Water: {waterCfg?.meterMode ?? 'submetered'}
                  {waterCfg?.lastReading !== null && waterCfg?.lastReading !== undefined
                    ? ` (Last: ${waterCfg.lastReading})`
                    : ''}
                  {waterCfg?.sharesRemainder ? ' • Splits zone remainder' : ''}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.statusChangerBtn,
                isOccupied ? styles.statusOccupied : styles.statusVacant,
              ]}
              onPress={() =>
                onUpdateUnit({
                  ...unit,
                  occupancyStatus: isOccupied ? 'vacant' : 'occupied',
                })
              }
              accessibilityRole="button"
              accessibilityLabel={`${unit.name} is ${
                isOccupied ? 'occupied' : 'vacant'
              }. Switch to ${isOccupied ? 'vacant' : 'occupied'}`}
            >
              <Text
                style={[
                  styles.statusChangerText,
                  isOccupied ? styles.statusOccupiedText : styles.statusVacantText,
                ]}
              >
                Status: {isOccupied ? 'Occupied' : 'Vacant'} (1-Tap to Switch to{' '}
                {isOccupied ? 'Vacant' : 'Occupied'})
              </Text>
            </TouchableOpacity>

            <View style={styles.enlargedActionsRow}>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => setEditingUnitId(unit.id)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${unit.name}`}
              >
                <Text style={styles.editBtnText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.addInlineBtn}
                onPress={() => setShowAddUnit(true)}
                accessibilityRole="button"
                accessibilityLabel="Add another room"
              >
                <Text style={styles.addInlineBtnText}>+ Add</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteInlineBtn}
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
                accessibilityRole="button"
                accessibilityLabel={`Delete room ${unit.name}`}
              >
                <Text style={styles.dangerText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </View>
    );
  };

  const renderUnitsWithOverflow = (units: UnitRecord[], groupKey: string) => {
    const hasOverflow = units.length > MAX_VISIBLE_UNITS_PER_FLOOR;
    const isExpanded = Boolean(expandedOverflowKeys[groupKey]);
    const visibleUnits =
      hasOverflow && !isExpanded ? units.slice(0, MAX_VISIBLE_UNITS_PER_FLOOR) : units;
    const hiddenCount = units.length - MAX_VISIBLE_UNITS_PER_FLOOR;

    return (
      <>
        {visibleUnits.map((unit) => renderUnitCard(unit))}
        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedOverflowKeys((prev) => ({ ...prev, [groupKey]: !isExpanded }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} extra units`
                : `Show ${hiddenCount} more units`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} extra unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} more unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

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
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setShowAddBuilding(true)}
          accessibilityRole="button"
          accessibilityLabel="Add building"
        >
          <Text style={styles.addBtnText}>+ Building</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
        {workspaces.map((ws) => {
          const active = workspace && ws.building.id === workspace.building.id;
          const renderUnitsWithOverflow = (units: UnitRecord[], groupKey: string) => {
    const hasOverflow = units.length > MAX_VISIBLE_UNITS_PER_FLOOR;
    const isExpanded = Boolean(expandedOverflowKeys[groupKey]);
    const visibleUnits =
      hasOverflow && !isExpanded ? units.slice(0, MAX_VISIBLE_UNITS_PER_FLOOR) : units;
    const hiddenCount = units.length - MAX_VISIBLE_UNITS_PER_FLOOR;

    return (
      <>
        {visibleUnits.map((unit) => renderUnitCard(unit))}
        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedOverflowKeys((prev) => ({ ...prev, [groupKey]: !isExpanded }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} extra units`
                : `Show ${hiddenCount} more units`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} extra unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} more unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  return (
            <TouchableOpacity
              key={ws.building.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setExpandedUnitId(null);
                setExpandedZoneId(null);
                onSelectBuilding(ws.building.id);
              }}
              accessibilityRole="tab"
              accessibilityLabel={ws.building.name}
              accessibilityState={{ selected: active }}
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
                  accessibilityRole="button"
                  accessibilityLabel={`Delete building ${workspace.building.name}`}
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
                accessibilityLabel="Default water landlady share in pesos"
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
                accessibilityLabel="Default water minimum charge in pesos"
              />
            </View>
          </View>

          {/* Rooms & Tenants Collapsible Dropdown */}
          <TouchableOpacity
            style={[styles.dropdownHeaderCard, roomsExpanded && styles.dropdownHeaderCardOpen]}
            onPress={() => {
              animateLayout();
              setRoomsExpanded((prev) => !prev);
              setExpandedUnitId(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Rooms and tenants, ${workspace.units.length} total`}
            accessibilityState={{ expanded: roomsExpanded }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>
                Rooms & Tenants ({workspace.units.length})
              </Text>
              <Text style={styles.dropdownSub}>
                {workspace.units.filter((u) => u.occupancyStatus === 'occupied').length} Occupied •{' '}
                {workspace.units.filter((u) => u.occupancyStatus !== 'occupied').length} Vacant • Tap
                to {roomsExpanded ? 'hide' : 'view'}
              </Text>
            </View>
            <AnimatedChevron expanded={roomsExpanded} color={COLORS.primaryDark} />
          </TouchableOpacity>

          {roomsExpanded ? (
            <View style={styles.dropdownBody}>
              <View style={styles.dropdownToolbar}>
                <Text style={styles.toolbarHint}>Tap a room card to enlarge</Text>
                <TouchableOpacity
                  style={styles.smallAddBtn}
                  onPress={() => setShowAddUnit(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Add room"
                >
                  <Text style={styles.smallAddText}>+ Add Room</Text>
                </TouchableOpacity>
              </View>

              {workspace.units.length === 0 ? (
                <Text style={styles.emptyDropdownText}>No rooms yet. Tap + Add Room above.</Text>
              ) : floorGroups.length > 1 ? (
                floorGroups.map((group) => {
                  const groupOpen = Boolean(expandedFloorKeys[group.key]);
                  const occCount = group.units.filter((u) => u.occupancyStatus === 'occupied').length;
                  const vacCount = group.units.length - occCount;
                  const renderUnitsWithOverflow = (units: UnitRecord[], groupKey: string) => {
    const hasOverflow = units.length > MAX_VISIBLE_UNITS_PER_FLOOR;
    const isExpanded = Boolean(expandedOverflowKeys[groupKey]);
    const visibleUnits =
      hasOverflow && !isExpanded ? units.slice(0, MAX_VISIBLE_UNITS_PER_FLOOR) : units;
    const hiddenCount = units.length - MAX_VISIBLE_UNITS_PER_FLOOR;

    return (
      <>
        {visibleUnits.map((unit) => renderUnitCard(unit))}
        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedOverflowKeys((prev) => ({ ...prev, [groupKey]: !isExpanded }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} extra units`
                : `Show ${hiddenCount} more units`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} extra unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} more unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  return (
                    <View key={group.key} style={styles.floorGroupWrap}>
                      <TouchableOpacity
                        style={[styles.floorGroupCard, groupOpen && styles.floorGroupCardOpen]}
                        onPress={() => {
                          animateLayout();
                          setExpandedFloorKeys((prev) => ({ ...prev, [group.key]: !groupOpen }));
                          setExpandedUnitId(null);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${group.title}, ${group.units.length} rooms`}
                        accessibilityState={{ expanded: groupOpen }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.floorGroupTitle}>
                            {group.title} ({group.units.length})
                          </Text>
                          <Text style={styles.dropdownSub}>
                            {occCount} Occupied • {vacCount} Vacant
                          </Text>
                        </View>
                        <AnimatedChevron expanded={groupOpen} color={COLORS.primaryDark} size={17} />
                      </TouchableOpacity>

                      {groupOpen ? (
                        <View style={styles.floorGroupBody}>
                          {renderUnitsWithOverflow(group.units, group.key)}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              ) : (
                renderUnitsWithOverflow(workspace.units, 'all')
              )}
            </View>
          ) : null}

          {/* Zones Collapsible Dropdown */}
          <TouchableOpacity
            style={[styles.dropdownHeaderCard, zonesExpanded && styles.dropdownHeaderCardOpen]}
            onPress={() => {
              animateLayout();
              setZonesExpanded((prev) => !prev);
              setExpandedZoneId(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Floor and meter zones, ${
              workspace.zones.electric.length + workspace.zones.water.length
            } total`}
            accessibilityState={{ expanded: zonesExpanded }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>
                Floor / Meter Zones (
                {workspace.zones.electric.length + workspace.zones.water.length})
              </Text>
              <Text style={styles.dropdownSub}>
                Shared floor meters & remainder zones • Tap to {zonesExpanded ? 'hide' : 'view'}
              </Text>
            </View>
            <AnimatedChevron expanded={zonesExpanded} color={COLORS.primaryDark} />
          </TouchableOpacity>

          {zonesExpanded ? (
            <View style={styles.dropdownBody}>
              <View style={styles.dropdownToolbar}>
                <Text style={styles.toolbarHint}>Tap a zone to enlarge actions</Text>
                <TouchableOpacity
                  style={styles.smallAddBtn}
                  onPress={() => setShowAddZone(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Add meter zone"
                >
                  <Text style={styles.smallAddText}>+ Add Zone</Text>
                </TouchableOpacity>
              </View>

              {(['electric', 'water'] as const).map((utility) =>
                workspace.zones[utility].map((zone) => {
                  const isEnlarged = expandedZoneId === zone.id;
                  const renderUnitsWithOverflow = (units: UnitRecord[], groupKey: string) => {
    const hasOverflow = units.length > MAX_VISIBLE_UNITS_PER_FLOOR;
    const isExpanded = Boolean(expandedOverflowKeys[groupKey]);
    const visibleUnits =
      hasOverflow && !isExpanded ? units.slice(0, MAX_VISIBLE_UNITS_PER_FLOOR) : units;
    const hiddenCount = units.length - MAX_VISIBLE_UNITS_PER_FLOOR;

    return (
      <>
        {visibleUnits.map((unit) => renderUnitCard(unit))}
        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedOverflowKeys((prev) => ({ ...prev, [groupKey]: !isExpanded }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} extra units`
                : `Show ${hiddenCount} more units`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} extra unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} more unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  return (
                    <View
                      key={zone.id}
                      style={[styles.card, isEnlarged && styles.enlargedCard]}
                    >
                      <TouchableOpacity
                        style={styles.unitTopRow}
                        onPress={() => {
                          animateLayout();
                          setExpandedZoneId(isEnlarged ? null : zone.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${zone.name}, ${utility} zone`}
                        accessibilityHint={
                          isEnlarged ? 'Collapses zone actions' : 'Expands zone actions'
                        }
                        accessibilityState={{ expanded: isEnlarged }}
                      >
                        <View style={{ flex: 1 }}>
                          <View style={styles.unitTitleRow}>
                            {utility === 'electric' ? (
                              <Zap size={15} color={COLORS.electric} strokeWidth={2.4} />
                            ) : (
                              <Droplets size={15} color={COLORS.water} strokeWidth={2.4} />
                            )}
                            <Text style={[styles.unitTitle, isEnlarged && styles.enlargedTitle]}>
                              {zone.name}
                            </Text>
                          </View>
                          <Text style={styles.unitSub}>
                            Mode: {zone.meterMode} • Remainder: {zone.remainderRule.replace('_', ' ')}
                          </Text>
                        </View>
                        <AnimatedChevron expanded={isEnlarged} size={16} />
                      </TouchableOpacity>

                      {isEnlarged ? (
                        <View style={styles.enlargedActionsRow}>
                          <TouchableOpacity
                            style={styles.smallToggleBtn}
                            onPress={() =>
                              onUpdateZone({
                                ...zone,
                                meterMode:
                                  zone.meterMode === 'submetered' ? 'absorber' : 'submetered',
                              })
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Switch ${zone.name} meter mode`}
                          >
                            <Text style={styles.smallToggleText}>Switch Mode</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.addInlineBtn}
                            onPress={() => setShowAddZone(true)}
                            accessibilityRole="button"
                            accessibilityLabel="Add meter zone"
                          >
                            <Text style={styles.addInlineBtnText}>+ Add Zone</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.deleteInlineBtn}
                            onPress={() =>
                              Alert.alert(
                                'Delete Zone',
                                `Remove zone "${zone.name}"? Rooms will stay intact.`,
                                [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Delete',
                                    style: 'destructive',
                                    onPress: () => onDeleteZone(zone.id),
                                  },
                                ]
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Delete zone ${zone.name}`}
                          >
                            <Text style={styles.dangerText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          ) : null}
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
              accessibilityLabel="Building name"
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Notes / Address (optional)"
              value={newBldgAddr}
              onChangeText={setNewBldgAddr}
              accessibilityLabel="Building notes or address, optional"
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity
                onPress={() => setShowAddBuilding(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel adding building"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveModalBtn}
                onPress={handleCreateBuilding}
                accessibilityRole="button"
                accessibilityLabel="Create building"
              >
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
              accessibilityLabel="Room label"
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Tenant Name (leave blank if vacant)"
              value={newTenantName}
              onChangeText={setNewTenantName}
              accessibilityLabel="Tenant name, leave blank if vacant"
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Monthly Rent ₱ (optional)"
              keyboardType="decimal-pad"
              value={newUnitRent}
              onChangeText={setNewUnitRent}
              accessibilityLabel="Monthly rent in pesos, optional"
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity
                onPress={() => setShowAddUnit(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel adding room"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveModalBtn}
                onPress={handleCreateUnit}
                accessibilityRole="button"
                accessibilityLabel="Add room"
              >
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
                  accessibilityRole="radio"
                  accessibilityLabel={u === 'electric' ? 'Electric zone' : 'Water zone'}
                  accessibilityState={{ selected: newZoneUtility === u }}
                >
                  <View style={styles.pillContentRow}>
                    {u === 'electric' ? (
                      <Zap size={13} color={COLORS.electric} strokeWidth={2.4} />
                    ) : (
                      <Droplets size={13} color={COLORS.water} strokeWidth={2.4} />
                    )}
                    <Text>{u === 'electric' ? 'Electric' : 'Water'}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.modalInput}
              placeholder="Zone Name (e.g. 2nd Floor Meter)"
              value={newZoneName}
              onChangeText={setNewZoneName}
              accessibilityLabel="Zone name"
            />
            <Text style={styles.modalLabel}>Zone Meter Mode</Text>
            <View style={styles.pillRow}>
              {(['submetered', 'absorber'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.pillChoice, newZoneMode === m && styles.pillChoiceActive]}
                  onPress={() => setNewZoneMode(m)}
                  accessibilityRole="radio"
                  accessibilityLabel={m === 'submetered' ? 'Has floor meter' : 'Absorber group'}
                  accessibilityState={{ selected: newZoneMode === m }}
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
                  accessibilityRole="radio"
                  accessibilityLabel={`${label} split`}
                  accessibilityState={{ selected: newZoneRule === r }}
                >
                  <Text>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalBtns}>
              <TouchableOpacity
                onPress={() => setShowAddZone(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel adding zone"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveModalBtn}
                onPress={handleCreateZone}
                accessibilityRole="button"
                accessibilityLabel="Add zone"
              >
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
          <TextInput
            style={styles.modalInput}
            value={name}
            onChangeText={setName}
            accessibilityLabel="Room label"
          />

          <Text style={styles.modalLabel}>Tenant Name</Text>
          <TextInput
            style={styles.modalInput}
            placeholder="Tenant name"
            value={tenantName}
            onChangeText={setTenantName}
            accessibilityLabel="Tenant name"
          />

          <Text style={styles.modalLabel}>Monthly Rent ₱ (optional)</Text>
          <TextInput
            style={styles.modalInput}
            keyboardType="decimal-pad"
            placeholder="0"
            value={rent}
            onChangeText={setRent}
            accessibilityLabel="Monthly rent in pesos, optional"
          />

          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Currently Occupied</Text>
            <Switch
              value={occupied}
              onValueChange={setOccupied}
              accessibilityLabel="Currently occupied"
            />
          </View>

          <View style={styles.subHeaderRow}>
            <Zap size={15} color={COLORS.electric} strokeWidth={2.5} />
            <Text style={styles.subHeader}>Electric Setup</Text>
          </View>
          <View style={styles.pillRow}>
            {(['submetered', 'absorber', 'fixed_amount', 'none'] as UnitMeterMode[]).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.pillChoice, elecMode === m && styles.pillChoiceActive]}
                onPress={() => setElecMode(m)}
                accessibilityRole="radio"
                accessibilityLabel={`Electric meter mode ${m.replace('_', ' ')}`}
                accessibilityState={{ selected: elecMode === m }}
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
                  accessibilityRole="radio"
                  accessibilityLabel="Electric zone, main root meter"
                  accessibilityState={{ selected: elecZone === null }}
                >
                  <Text style={styles.pillText}>Main (Root)</Text>
                </TouchableOpacity>
                {workspace.zones.electric.map((z) => (
                  <TouchableOpacity
                    key={z.id}
                    style={[styles.pillChoice, elecZone === z.id && styles.pillChoiceActive]}
                    onPress={() => setElecZone(z.id)}
                    accessibilityRole="radio"
                    accessibilityLabel={`Electric zone ${z.name}`}
                    accessibilityState={{ selected: elecZone === z.id }}
                  >
                    <Text style={styles.pillText}>{z.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Shares Hallway/Zone Remainder</Text>
            <Switch
              value={elecShares}
              onValueChange={setElecShares}
              accessibilityLabel="Shares hallway or zone remainder, electric"
            />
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
                accessibilityLabel="Last saved electric reading"
              />
            </>
          ) : null}

          <View style={styles.subHeaderRow}>
            <Droplets size={15} color={COLORS.water} strokeWidth={2.5} />
            <Text style={styles.subHeader}>Water Setup</Text>
          </View>
          <View style={styles.pillRow}>
            {(['submetered', 'absorber', 'fixed_amount', 'none'] as UnitMeterMode[]).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.pillChoice, waterMode === m && styles.pillChoiceActive]}
                onPress={() => setWaterMode(m)}
                accessibilityRole="radio"
                accessibilityLabel={`Water meter mode ${m.replace('_', ' ')}`}
                accessibilityState={{ selected: waterMode === m }}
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
                  accessibilityRole="radio"
                  accessibilityLabel="Water zone, main root meter"
                  accessibilityState={{ selected: waterZone === null }}
                >
                  <Text style={styles.pillText}>Main (Root)</Text>
                </TouchableOpacity>
                {workspace.zones.water.map((z) => (
                  <TouchableOpacity
                    key={z.id}
                    style={[styles.pillChoice, waterZone === z.id && styles.pillChoiceActive]}
                    onPress={() => setWaterZone(z.id)}
                    accessibilityRole="radio"
                    accessibilityLabel={`Water zone ${z.name}`}
                    accessibilityState={{ selected: waterZone === z.id }}
                  >
                    <Text style={styles.pillText}>{z.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          <View style={styles.switchRow}>
            <Text style={styles.modalLabel}>Shares Water Remainder</Text>
            <Switch
              value={waterShares}
              onValueChange={setWaterShares}
              accessibilityLabel="Shares water remainder"
            />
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
                accessibilityLabel="Last saved water reading"
              />
            </>
          ) : null}

          <View style={styles.modalBtns}>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel editing room"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.saveModalBtn}
              onPress={handleSave}
              accessibilityRole="button"
              accessibilityLabel="Save room changes"
            >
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
  dropdownHeaderCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownHeaderCardOpen: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  dropdownSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  chevron: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginLeft: SPACING.sm,
  },
  dropdownBody: {
    marginBottom: SPACING.sm,
  },
  floorGroupWrap: {
    marginBottom: SPACING.xs,
  },
  floorGroupCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  floorGroupCardOpen: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.cardMuted,
  },
  floorGroupTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  floorGroupBody: {
    paddingLeft: SPACING.sm,
  },
  overflowCard: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    marginBottom: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overflowCardText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  dropdownToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
    paddingHorizontal: 2,
  },
  toolbarHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  emptyDropdownText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.md,
  },
  enlargedCard: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    padding: SPACING.lg,
  },
  enlargedTitle: {
    fontSize: 17,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusChangerBtn: {
    marginTop: SPACING.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  statusChangerText: {
    fontSize: 12,
    fontWeight: '800',
  },
  enlargedActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  addInlineBtn: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  addInlineBtnText: {
    color: COLORS.primaryDark,
    fontWeight: '700',
    fontSize: 12,
  },
  deleteInlineBtn: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  smallAddBtn: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  smallAddText: { color: COLORS.primaryDark, fontWeight: '700', fontSize: 12 },
  unitTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  unitTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  unitTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  unitSub: { fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  statusPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: RADIUS.pill },
  statusOccupied: { backgroundColor: COLORS.successSoft },
  statusVacant: { backgroundColor: COLORS.border },
  statusPillText: { fontSize: 12, fontWeight: '700' },
  statusOccupiedText: { color: COLORS.success },
  statusVacantText: { color: COLORS.vacantText },
  metaGrid: { marginTop: SPACING.sm, gap: 3 },
  metaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  metaLine: { fontSize: 12, color: COLORS.textSecondary, flex: 1 },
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
    paddingHorizontal: 14,
    paddingVertical: 7,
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
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  subHeader: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primaryDark,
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
  pillContentRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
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
