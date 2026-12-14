# Escalado de Atipax en Amazon EKS

El contenedor web existente se ejecuta en Amazon EKS. El HPA agrega o retira replicas segun CPU, entre 2 y 5, con objetivo del 65 %. El VPA ajusta la memoria solicitada por replica entre 64 y 256 MiB y ajusta el limite proporcionalmente. Usa el modo Recreate, que puede reemplazar un pod para ajustar sus recursos. El presupuesto de interrupcion permite reemplazar un pod mientras queda al menos uno disponible durante esas interrupciones voluntarias.

Este manifiesto escala la capa web. Las operaciones de la app siguen usando Supabase.

## Prueba con un cluster

Se necesita un cluster EKS con nodos disponibles, Metrics Server y VPA instalados. Construye la imagen con la configuracion de Supabase y publicala en un registro accesible desde el cluster. En una copia de autoscaling.json sustituye atipax-web:configurar por ese nombre de imagen con una etiqueta de version. Aplica la copia con kubectl apply -f y verifica que se creen el Deployment, Service, HPA, VPA y PodDisruptionBudget.

El Service es interno. Para comprobar el contenedor sin abrirlo en internet:

    kubectl port-forward svc/atipax-web 8080:80
    kubectl get hpa,vpa,pods -w

En otra terminal, abre http://localhost:8080/kiosco/. Para probar la capacidad horizontal, genera trafico contra el Service dentro del cluster y observa la cantidad de replicas. Para probar la vertical, consulta kubectl describe vpa atipax-web. Al disponer de recomendaciones de memoria, verifica el cambio en los recursos de los pods. La carga y la capacidad disponible determinan si se escala; una compilacion local no demuestra ese comportamiento.

- [Escalado horizontal en EKS](https://docs.aws.amazon.com/eks/latest/userguide/horizontal-pod-autoscaler.html)
- [Escalado vertical en EKS](https://docs.aws.amazon.com/eks/latest/userguide/vertical-pod-autoscaler.html)
