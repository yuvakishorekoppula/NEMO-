// NEMO Service Worker notification click handler for background/closed-app deep-linking
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  var targetScreen = data.targetScreen || 'dashboard';
  var targetFilter = data.targetFilter ? '&filter=' + encodeURIComponent(data.targetFilter) : '';
  var targetUrl = '/?screen=' + encodeURIComponent(targetScreen) + targetFilter;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          client.postMessage({
            type: 'NEMO_NOTIFICATION_TAP',
            targetScreen: targetScreen,
            targetFilter: data.targetFilter || ''
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
