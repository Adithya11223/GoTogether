import React, { createContext, useCallback, useContext, useState } from 'react';

import { LocationPoint, VehicleType } from '@/types/models';

export interface SearchState {
  origin: string;
  destination: string;
  originPoint: LocationPoint | null;
  destinationPoint: LocationPoint | null;
  vehicleMode: VehicleType | 'all';
  selectedDate: Date;
  flexibleDates: boolean;
  passengers: number;
  spareHelmetNeeded: boolean;
  cabinLuggage: boolean;
  recentLocations: LocationPoint[];
}

interface SearchContextValue extends SearchState {
  setOrigin: (origin: string) => void;
  setDestination: (destination: string) => void;
  setOriginPoint: (point: LocationPoint | null) => void;
  setDestinationPoint: (point: LocationPoint | null) => void;
  setVehicleMode: (mode: VehicleType | 'all') => void;
  setSelectedDate: (date: Date) => void;
  setFlexibleDates: (flexible: boolean) => void;
  setPassengers: (count: number) => void;
  setSpareHelmetNeeded: (needed: boolean) => void;
  setCabinLuggage: (needed: boolean) => void;
  swapLocations: () => void;
}

const initialState: SearchState = {
  origin: '',
  destination: '',
  originPoint: null,
  destinationPoint: null,
  vehicleMode: 'all',
  selectedDate: new Date(),
  flexibleDates: false,
  passengers: 1,
  spareHelmetNeeded: false,
  cabinLuggage: false,
  recentLocations: [],
};

const SearchContext = createContext<SearchContextValue>({
  ...initialState,
  setOrigin: () => {},
  setDestination: () => {},
  setOriginPoint: () => {},
  setDestinationPoint: () => {},
  setVehicleMode: () => {},
  setSelectedDate: () => {},
  setFlexibleDates: () => {},
  setPassengers: () => {},
  setSpareHelmetNeeded: () => {},
  setCabinLuggage: () => {},
  swapLocations: () => {},
});

export function SearchProvider({ children }: { children: React.ReactNode }) {
  const [origin, setOriginRaw] = useState('');
  const [destination, setDestinationRaw] = useState('');
  const [originPoint, setOriginPointRaw] = useState<LocationPoint | null>(null);
  const [destinationPoint, setDestinationPointRaw] = useState<LocationPoint | null>(null);
  const [vehicleMode, setVehicleMode] = useState<VehicleType | 'all'>('all');
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [flexibleDates, setFlexibleDates] = useState(false);
  const [passengers, setPassengersRaw] = useState(1);
  const [spareHelmetNeeded, setSpareHelmetNeeded] = useState(false);
  const [cabinLuggage, setCabinLuggage] = useState(false);
  const [recentLocations, setRecentLocations] = useState<LocationPoint[]>([]);

  const recordRecent = useCallback((point: LocationPoint) => {
    setRecentLocations((prev) =>
      [point, ...prev.filter((item) => item.address !== point.address)].slice(0, 5)
    );
  }, []);

  const setOrigin = useCallback((value: string) => {
    setOriginRaw(value);
    if (!value.trim()) setOriginPointRaw(null);
  }, []);

  const setDestination = useCallback((value: string) => {
    setDestinationRaw(value);
    if (!value.trim()) setDestinationPointRaw(null);
  }, []);

  const setOriginPoint = useCallback(
    (point: LocationPoint | null) => {
      setOriginPointRaw(point);
      if (point) {
        setOriginRaw(point.name || point.city);
        recordRecent(point);
      }
    },
    [recordRecent]
  );

  const setDestinationPoint = useCallback(
    (point: LocationPoint | null) => {
      setDestinationPointRaw(point);
      if (point) {
        setDestinationRaw(point.name || point.city);
        recordRecent(point);
      }
    },
    [recordRecent]
  );

  const setPassengers = useCallback((count: number) => {
    setPassengersRaw(Math.max(1, Math.min(3, count)));
  }, []);

  const swapLocations = useCallback(() => {
    setOriginRaw(destination);
    setDestinationRaw(origin);
    setOriginPointRaw(destinationPoint);
    setDestinationPointRaw(originPoint);
  }, [origin, destination, originPoint, destinationPoint]);

  return (
    <SearchContext.Provider
      value={{
        origin,
        destination,
        originPoint,
        destinationPoint,
        vehicleMode,
        selectedDate,
        flexibleDates,
        passengers,
        spareHelmetNeeded,
        cabinLuggage,
        recentLocations,
        setOrigin,
        setDestination,
        setOriginPoint,
        setDestinationPoint,
        setVehicleMode,
        setSelectedDate,
        setFlexibleDates,
        setPassengers,
        setSpareHelmetNeeded,
        setCabinLuggage,
        swapLocations,
      }}>
      {children}
    </SearchContext.Provider>
  );
}

export function useSearch() {
  return useContext(SearchContext);
}
