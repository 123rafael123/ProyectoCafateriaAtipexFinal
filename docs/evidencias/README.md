# Evidencias del despliegue

## Capturas disponibles

1. `01-oci-creacion-vm.png`: solicitud de creación de la VM `atipax-docker-vm` en estado Provisioning.
2. `02-oci-vnic-red.png`: VNIC `atipax-vnic`, subnet pública e información de red de la VM.

## Capturas que todavía deben añadirse

3. Docker Desktop con `atipax-cafeteria` ejecutándose y el puerto `8080:80`.
4. Aplicación funcionando en `http://localhost:8080`.
5. GitHub Actions mostrando el workflow exitoso.
6. Docker Hub mostrando las etiquetas `latest` y `sha-5c1a2ab`.
7. Detalles de la VM OCI en estado `Running`, incluyendo shape e IP pública.
8. Regla de ingreso TCP 80 en la Security List de OCI.
9. Terminal SSH con la instalación de Docker.
10. Terminal con `docker pull`, `docker ps` y `curl -I http://localhost`.
11. Aplicación abierta mediante `http://IP_PUBLICA`.

No incluir tokens, contraseñas, claves privadas ni datos de tarjeta en las capturas.
