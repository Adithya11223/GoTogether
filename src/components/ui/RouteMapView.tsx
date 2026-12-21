import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import { AppPalette } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { LocationPoint } from '@/types/models';
import { decodePolyline } from '@/utils/ride-matching';

export interface MapRouteLine {
  id: string;
  polyline: string;
  color?: string;
  label?: string;
}

interface RouteMapViewProps {
  origin?: LocationPoint | null;
  destination?: LocationPoint | null;
  routes?: MapRouteLine[];
  activeRouteId?: string;
  onSelectRoute?: (routeId: string) => void;
  style?: StyleProp<ViewStyle>;
  interactive?: boolean;
}

const DEFAULT_INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };

function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeLabel(value?: string): string {
  return String(value || '')
    .replace(/[<>&"'`]/g, '')
    .slice(0, 80);
}

export function RouteMapView({
  origin,
  destination,
  routes = [],
  activeRouteId,
  onSelectRoute,
  style,
  interactive = true,
}: RouteMapViewProps) {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const html = useMemo(() => {
    const decodedRoutes = routes.map((route) => ({
      id: route.id,
      color: route.color || Palette.primary,
      label: route.label || '',
      coords: route.polyline
        ? decodePolyline(route.polyline).map((pt) => [pt.latitude, pt.longitude])
        : origin && destination
          ? [
              [origin.latitude, origin.longitude],
              [destination.latitude, destination.longitude],
            ]
          : [],
    }));

    const payload = escapeJsonForScript({
      origin: origin
        ? {
            lat: Number(origin.latitude) || 0,
            lng: Number(origin.longitude) || 0,
            label: sanitizeLabel(origin.name || origin.city),
          }
        : null,
      destination: destination
        ? {
            lat: Number(destination.latitude) || 0,
            lng: Number(destination.longitude) || 0,
            label: sanitizeLabel(destination.name || destination.city),
          }
        : null,
      routes: decodedRoutes,
      activeRouteId: activeRouteId || decodedRoutes[0]?.id || '',
      interactive,
      defaultCenter: DEFAULT_INDIA_CENTER,
    });

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #EFEFF1; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    .leaflet-control-attribution { font-size: 9px !important; background: rgba(255,255,255,0.75) !important; }
    .gt-pin { width: 18px; height: 18px; border-radius: 9px; border: 3px solid #FFFFFF; box-shadow: 0 2px 8px rgba(15,23,42,0.28); }
    .gt-pin-origin { background: #0F766E; }
    .gt-pin-dest { background: #15803D; }
    .gt-label { background: rgba(255,255,255,0.95); border: 1px solid #D9E5E2; border-radius: 999px; padding: 2px 8px; font-size: 11px; font-weight: 600; color: #0F172A; white-space: nowrap; box-shadow: 0 2px 6px rgba(15,23,42,0.12); }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    (function() {
      var data = ${payload};
      var map = L.map('map', {
        zoomControl: false,
        dragging: data.interactive,
        touchZoom: data.interactive,
        scrollWheelZoom: data.interactive,
        doubleClickZoom: data.interactive,
      }).setView([data.defaultCenter.lat, data.defaultCenter.lng], 5);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      var boundsPoints = [];

      // Draw inactive routes first so active route stays on top
      var sortedRoutes = data.routes.slice().sort(function(a, b) {
        return (a.id === data.activeRouteId ? 1 : 0) - (b.id === data.activeRouteId ? 1 : 0);
      });

      sortedRoutes.forEach(function(route) {
        if (!route.coords || route.coords.length < 2) return;
        var isActive = route.id === data.activeRouteId;
        route.coords.forEach(function(c) { boundsPoints.push(c); });

        L.polyline(route.coords, {
          color: '#FFFFFF',
          weight: isActive ? 9 : 7,
          opacity: isActive ? 0.95 : 0.8,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);

        var line = L.polyline(route.coords, {
          color: isActive ? route.color : '#64748B',
          weight: isActive ? 5.5 : 4,
          opacity: isActive ? 1 : 0.65,
          dashArray: isActive ? null : '8 7',
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);

        line.on('click', function() {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'selectRoute', id: route.id }));
          }
        });
      });

      function escapeHtml(s) {
        return String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      if (data.origin) {
        var oPt = [data.origin.lat, data.origin.lng];
        boundsPoints.push(oPt);
        L.marker(oPt, {
          icon: L.divIcon({ className: '', html: '<div class="gt-pin gt-pin-origin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] })
        }).addTo(map).bindTooltip(escapeHtml(data.origin.label), { permanent: true, direction: 'top', offset: [0, -10], className: 'gt-label' });
      }

      if (data.destination) {
        var dPt = [data.destination.lat, data.destination.lng];
        boundsPoints.push(dPt);
        L.marker(dPt, {
          icon: L.divIcon({ className: '', html: '<div class="gt-pin gt-pin-dest"></div>', iconSize: [18, 18], iconAnchor: [9, 9] })
        }).addTo(map).bindTooltip(escapeHtml(data.destination.label), { permanent: true, direction: 'bottom', offset: [0, 10], className: 'gt-label' });
      }

      if (boundsPoints.length >= 2) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [44, 44] });
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 13);
      }
    })();
  </script>
</body>
</html>`;
  }, [origin, destination, routes, activeRouteId, interactive, Palette.primary]);

  const handleMessage = (event: WebViewMessageEvent) => {
    if (!onSelectRoute) return;
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type?: string; id?: string };
      if (msg.type === 'selectRoute' && typeof msg.id === 'string' && msg.id.length <= 120) {
        onSelectRoute(msg.id);
      }
    } catch {
      // ignore malformed messages
    }
  };

  return (
    <View style={[styles.container, style]}>
      <WebView
        source={{ html }}
        originWhitelist={['about:blank', 'data:text/html']}
        onShouldStartLoadWithRequest={(req) =>
          req.url === 'about:blank' || req.url.startsWith('data:text/html')
        }
        javaScriptEnabled
        domStorageEnabled
        onMessage={handleMessage}
        scrollEnabled={false}
        style={styles.webview}
      />
    </View>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceMuted,
  },
  webview: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
  },
});
