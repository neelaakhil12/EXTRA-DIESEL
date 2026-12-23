/**
 * Shared Leaflet + OSRM live road-routing and off-route re-routing JS snippet
 * used inside WebView/iframe maps in TrackOrderScreen and DeliveryDashboardScreen.
 */
export function getLeafletLiveRoutingScript(options: {
  destLatExpr: string;
  destLonExpr: string;
  initialLatExpr: string;
  initialLonExpr: string;
  removeDepotOnMove?: boolean;
}): string {
  const {
    destLatExpr,
    destLonExpr,
    initialLatExpr,
    initialLonExpr,
    removeDepotOnMove = false,
  } = options;

  return `
    var currentRouteCoords = [];
    var lastRerouteTime = 0;
    var isRerouting = false;

    function fetchAndDrawRoute(originLat, originLon, fitMap) {
      if (isRerouting) return;
      if (typeof originLat !== 'number' || typeof originLon !== 'number' || isNaN(originLat) || isNaN(originLon)) return;
      isRerouting = true;
      lastRerouteTime = Date.now();
      var osrmUrl = 'https://router.project-osrm.org/route/v1/driving/' + originLon + ',' + originLat + ';' + (${destLonExpr}) + ',' + (${destLatExpr}) + '?overview=full&geometries=geojson';
      fetch(osrmUrl)
        .then(function(res) { return res.json(); })
        .then(function(data) {
          isRerouting = false;
          if (data && data.routes && data.routes[0] && data.routes[0].geometry && Array.isArray(data.routes[0].geometry.coordinates)) {
            var roadCoords = data.routes[0].geometry.coordinates.map(function(pt) {
              return [pt[1], pt[0]];
            });
            if (roadCoords.length > 1) {
              currentRouteCoords = roadCoords;
              routeOuter.setLatLngs(roadCoords);
              routeInner.setLatLngs(roadCoords);
              if (fitMap) {
                map.fitBounds(L.latLngBounds(roadCoords), { padding: [40, 40] });
              }
            }
          }
        })
        .catch(function() {
          isRerouting = false;
        });
    }

    function closestRouteInfo(lat, lon, coords) {
      var metersPerLat = 111320;
      var metersPerLon = 111320 * Math.cos(lat * Math.PI / 180);
      var minDist = Infinity;
      var closestIdx = 0;
      for (var i = 0; i < coords.length - 1; i++) {
        var ax = (coords[i][1] - lon) * metersPerLon;
        var ay = (coords[i][0] - lat) * metersPerLat;
        var bx = (coords[i + 1][1] - lon) * metersPerLon;
        var by = (coords[i + 1][0] - lat) * metersPerLat;
        var dx = bx - ax;
        var dy = by - ay;
        var lenSq = dx * dx + dy * dy;
        var t = lenSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
        var px = ax + t * dx;
        var py = ay + t * dy;
        var dist = Math.sqrt(px * px + py * py);
        if (dist < minDist) {
          minDist = dist;
          closestIdx = i;
        }
      }
      return { minDistMeters: minDist, closestIdx: closestIdx };
    }

    // Initial route fetch
    fetchAndDrawRoute(${initialLatExpr}, ${initialLonExpr}, true);

    function updateTankerPos(newLat, newLon, explicitAngle) {
      if (typeof newLat !== 'number' || typeof newLon !== 'number' || isNaN(newLat) || isNaN(newLon)) return;

      var dLat = newLat - prevGpsLat;
      var dLon = newLon - prevGpsLon;
      var distSq = dLat * dLat + dLon * dLon;

      if (distSq > 0.00000005) {
        var bearing = (typeof explicitAngle === 'number' && !isNaN(explicitAngle) && explicitAngle > 0 && explicitAngle <= 360)
          ? explicitAngle
          : calculateBearing(prevGpsLat, prevGpsLon, newLat, newLon);
        targetAngle = bearing;
        prevGpsLat = newLat;
        prevGpsLon = newLon;
      }

      targetLat = newLat;
      targetLon = newLon;

      ${removeDepotOnMove ? `
      if (window.depotMarkerObj && map.hasLayer(window.depotMarkerObj)) {
        map.removeLayer(window.depotMarkerObj);
      }` : ''}

      var now = Date.now();
      if (currentRouteCoords.length > 1) {
        var info = closestRouteInfo(newLat, newLon, currentRouteCoords);
        if (info.minDistMeters > 45) {
          // Captain went off the current blue route (>45m away) -> re-route along new road
          if (now - lastRerouteTime >= 8000) {
            fetchAndDrawRoute(newLat, newLon, false);
          }
        } else {
          // Still on route -> trim passed portion so blue line leads ahead of tanker
          var remaining = [[newLat, newLon]].concat(currentRouteCoords.slice(info.closestIdx + 1));
          if (remaining.length > 1) {
            routeOuter.setLatLngs(remaining);
            routeInner.setLatLngs(remaining);
          }
        }
      } else if (now - lastRerouteTime >= 8000) {
        fetchAndDrawRoute(newLat, newLon, false);
      }
    }

    function onIncomingGps(data) {
      if (!data) return;
      var nLat = parseFloat(data.lat);
      var nLon = parseFloat(data.lon);
      if (!isNaN(nLat) && !isNaN(nLon)) {
        updateTankerPos(nLat, nLon, data.heading);
      }
    }
    window.onIncomingGps = onIncomingGps;

    window.addEventListener('message', function(event) {
      try {
        var msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (msg && (msg.type === 'BOWSER_GPS' || msg.lat !== undefined)) {
          onIncomingGps(msg);
        }
      } catch (err) {}
    });
  `;
}
