import type { VehicleType } from '@/types/models';

export interface SeatLayoutOptions {
  vehicleType?: VehicleType;
  totalSeatingCapacity?: number;
  seatStyle?: 'captain' | 'bench';
  drivingSide?: 'rhd' | 'lhd';
}

export interface SeatLayoutRow {
  ids: string[];
  driverCol?: number;
}

export interface SeatPositionInfo {
  /** Normalized rows matching the physical cabin (front → rear). */
  rows: SeatLayoutRow[];
  /** Human-friendly description with zero cryptic codes, e.g. "Front • Beside you" or "Back • Left". */
  label: string;
  /** True when the seat is directly next to the driver in the front row. */
  isBesideDriver: boolean;
  /** Normalized seat IDs matched by the passenger. */
  seatIds: string[];
  /** Whether the vehicle is a bike. */
  isBike: boolean;
}

function getCarRows(
  capacity: number,
  seatStyle: 'captain' | 'bench',
  drivingSide: 'rhd' | 'lhd'
): SeatLayoutRow[] {
  const isLhd = drivingSide === 'lhd';
  const front: SeatLayoutRow = isLhd
    ? { ids: ['Driver', 'A1'], driverCol: 0 }
    : { ids: ['A1', 'Driver'], driverCol: 1 };

  if (capacity >= 8) {
    return [
      front,
      { ids: ['B1', 'B2', 'B3'] },
      { ids: ['C1', 'C2', 'C3'] },
    ];
  }
  if (capacity >= 6) {
    return [
      front,
      { ids: seatStyle === 'captain' ? ['B1', 'B2'] : ['B1', 'B2'] },
      { ids: ['C1', 'C2'] },
    ];
  }
  return [front, { ids: ['B1', 'B2', 'B3'] }];
}

function describeSingleSeat(
  seatId: string,
  rows: SeatLayoutRow[],
  isBike: boolean,
  perspective: 'driver' | 'passenger'
): { rowName: string; position: string; isBesideDriver: boolean } {
  const normalized = seatId.trim().toUpperCase();
  if (isBike || normalized === 'PILLION' || normalized === 'P1') {
    return {
      rowName: 'Pillion',
      position: perspective === 'driver' ? 'Behind you' : 'Behind rider',
      isBesideDriver: false,
    };
  }

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    const cIdx = row.ids.findIndex((id) => id.toUpperCase() === normalized);
    if (cIdx === -1) continue;

    // Front row next to driver
    if (rIdx === 0) {
      return {
        rowName: 'Front',
        position: perspective === 'driver' ? 'Beside you' : 'Beside host',
        isBesideDriver: true,
      };
    }

    const isLastRow = rIdx === rows.length - 1;
    const rowName = rows.length === 2 ? 'Back' : isLastRow ? 'Last row' : 'Middle';

    const count = row.ids.length;
    let position = 'Seat';
    if (count === 2) {
      position = cIdx === 0 ? 'Left' : 'Right';
    } else if (count === 3) {
      position = cIdx === 0 ? 'Left' : cIdx === 1 ? 'Middle' : 'Right';
    } else {
      position = cIdx === 0 ? 'Left' : cIdx === count - 1 ? 'Right' : 'Middle';
    }

    return { rowName, position, isBesideDriver: false };
  }

  return { rowName: 'Seat', position: seatId.trim(), isBesideDriver: false };
}

/**
 * Converts stored seat IDs (`A1`, `B1`, `B2`, `C1`, etc.) into plain-English cabin locations
 * plus the physical row matrix for rendering a tiny visual mini-seat diagram.
 */
export function describeSeatPositions(
  seatLabels: string[] | undefined,
  options: SeatLayoutOptions = {},
  perspective: 'driver' | 'passenger' = 'driver'
): SeatPositionInfo | null {
  const isBike = options.vehicleType === 'bike';
  const cleaned = (seatLabels ?? []).map((s) => s.trim()).filter(Boolean);

  if (cleaned.length === 0) {
    if (isBike) {
      return {
        rows: [{ ids: ['Driver'], driverCol: 0 }, { ids: ['Pillion'] }],
        label: perspective === 'driver' ? 'Pillion • Behind you' : 'Pillion • Behind rider',
        isBesideDriver: false,
        seatIds: ['Pillion'],
        isBike: true,
      };
    }
    return null;
  }

  if (isBike) {
    return {
      rows: [{ ids: ['Driver'], driverCol: 0 }, { ids: ['Pillion'] }],
      label: perspective === 'driver' ? 'Pillion • Behind you' : 'Pillion • Behind rider',
      isBesideDriver: false,
      seatIds: cleaned.map((id) => (id.toUpperCase() === 'DRIVER' ? id : 'Pillion')),
      isBike: true,
    };
  }

  const capacity = options.totalSeatingCapacity ?? 5;
  const seatStyle = options.seatStyle ?? (capacity === 6 ? 'captain' : 'bench');
  const drivingSide = options.drivingSide ?? 'rhd';
  const rows = getCarRows(capacity, seatStyle, drivingSide);

  const described = cleaned.map((id) => describeSingleSeat(id, rows, false, perspective));
  const isBesideDriver = described.some((d) => d.isBesideDriver);

  let label = '';
  if (described.length === 1) {
    label = `${described[0].rowName} • ${described[0].position}`;
  } else {
    // Group seats in the same row cleanly, e.g. "Back • Left & Middle"
    const byRow = new Map<string, string[]>();
    for (const item of described) {
      const list = byRow.get(item.rowName) ?? [];
      if (!list.includes(item.position)) list.push(item.position);
      byRow.set(item.rowName, list);
    }
    label = Array.from(byRow.entries())
      .map(([rowName, positions]) => `${rowName} • ${positions.join(' & ')}`)
      .join(', ');
  }

  return {
    rows,
    label,
    isBesideDriver,
    seatIds: cleaned.map((s) => s.toUpperCase()),
    isBike: false,
  };
}
