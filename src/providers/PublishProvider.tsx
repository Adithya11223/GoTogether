import React, { createContext, useCallback, useContext, useState } from 'react';

import { RouteAlternative } from '@/services/location-search';
import { LocationPoint, Vehicle } from '@/types/models';

interface PublishContextValue {
  selectedVehicle: Vehicle | null;
  originPoint: LocationPoint | null;
  destinationPoint: LocationPoint | null;
  routeOptions: RouteAlternative[];
  selectedRouteId: string | null;
  setSelectedVehicle: (vehicle: Vehicle | null) => void;
  setOriginPoint: (point: LocationPoint | null) => void;
  setDestinationPoint: (point: LocationPoint | null) => void;
  setRouteOptions: (routes: RouteAlternative[]) => void;
  setSelectedRouteId: (id: string | null) => void;
  resetPublishDraft: () => void;
}

const PublishContext = createContext<PublishContextValue>({
  selectedVehicle: null,
  originPoint: null,
  destinationPoint: null,
  routeOptions: [],
  selectedRouteId: null,
  setSelectedVehicle: () => {},
  setOriginPoint: () => {},
  setDestinationPoint: () => {},
  setRouteOptions: () => {},
  setSelectedRouteId: () => {},
  resetPublishDraft: () => {},
});

export function PublishProvider({ children }: { children: React.ReactNode }) {
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [originPoint, setOriginPoint] = useState<LocationPoint | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<LocationPoint | null>(null);
  const [routeOptions, setRouteOptions] = useState<RouteAlternative[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  const resetPublishDraft = useCallback(() => {
    setSelectedVehicle(null);
    setOriginPoint(null);
    setDestinationPoint(null);
    setRouteOptions([]);
    setSelectedRouteId(null);
  }, []);

  return (
    <PublishContext.Provider
      value={{
        selectedVehicle,
        originPoint,
        destinationPoint,
        routeOptions,
        selectedRouteId,
        setSelectedVehicle,
        setOriginPoint,
        setDestinationPoint,
        setRouteOptions,
        setSelectedRouteId,
        resetPublishDraft,
      }}>
      {children}
    </PublishContext.Provider>
  );
}

export function usePublish() {
  return useContext(PublishContext);
}
