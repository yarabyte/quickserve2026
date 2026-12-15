# Firebase (projet `quick-serve-f3296`)

Le backend envoie les push via **FCM**. Remplacez les stubs par les vrais fichiers Console Firebase :

| Variante | Bundle / package | Fichiers |
|---|---|---|
| consumer | `com.hrskills.quickserve` | `consumer/GoogleService-Info.plist`, `consumer/google-services.json` |
| courier | `com.hrskills.quickservecourier` | `courier/GoogleService-Info.plist`, `courier/google-services.json` |

Sans fichiers valides : rebuild natif possible, mais `messaging().getToken()` échouera sur device.
