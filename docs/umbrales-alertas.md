# Umbrales de los avisos: datos para decidir

Los umbrales por defecto de las reglas (`DEFAULT_ALERT_THRESHOLDS`) son provisionales. Este
informe dice cuántos avisos habría dado cada uno en un día real, para que el experto los confirme
o los cambie.

## Qué se midió

Los fenómenos que el pipeline guardó el **27 de diciembre de 2026 (UTC)**: 1291 volúmenes de 11
radares del Golfo y Florida. Pasan por el mismo evaluador que usa el motor, con el intervalo mínimo
de 30 minutos por celda y **sin** el tope diario, para ver el volumen real.

Las reglas de punto son una malla de 275 ubicaciones, a ±120 km de cada radar, con 30 km de radio.
Las columnas dan los avisos **por regla en ese día**.

!!! warning "Es un solo día"
    Fue un día con bastante convección y ninguna firma de tornado en los datos. No representa un
    día tranquilo ni un brote severo, y no dice nada sobre aciertos o fallos: solo cuenta avisos. El
    pipeline guarda unas 72 horas, así que para comparar hay que volcar los datos el mismo día de
    cada episodio (`scripts/alert-thresholds.mjs`).

## Resultados

### Celda intensa, punto a 30 km

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| 40 dBZ | 77 % | 10 | 40 | 70 | 33 % |
| 45 dBZ | 67 % | 4 | 16 | 28 | 4 % |
| 50 dBZ | 38 % | 0 | 5 | 16 | 0 % |
| 55 dBZ | 11 % | 0 | 1 | 9 | 0 % |
| 60 dBZ | 1 % | 0 | 0 | 2 | 0 % |

### Celda acercándose

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| 40 dBZ | 77 % | 6 | 25 | 43 | 16 % |
| 45 dBZ | 68 % | 2 | 10 | 16 | 0 % |
| 50 dBZ | 40 % | 0 | 4 | 10 | 0 % |
| 55 dBZ | 12 % | 0 | 1 | 8 | 0 % |

### Mesociclón

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| rango 1 | 6 % | 0 | 0 | 7 | 0 % |
| rango 3 | 6 % | 0 | 0 | 7 | 0 % |
| rango 5 | 6 % | 0 | 0 | 7 | 0 % |
| rango 7 | 1 % | 0 | 0 | 1 | 0 % |

### Firma de tornado

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| activada | 0 % | 0 | 0 | 0 | 0 % |

### Celda intensa, 50 dBZ: todos los radares que cubren el punto o solo el más cercano

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| todos | 38 % | 0 | 5 | 16 | 0 % |
| el más cercano | 36 % | 0 | 4 | 12 | 0 % |

### Celda intensa, radar completo

| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (20) |
|---|---|---|---|---|---|
| 50 dBZ | 100 % | 23 | 72 | 80 | 64 % |
| 55 dBZ | 82 % | 5 | 13 | 28 | 9 % |
| 60 dBZ | 27 % | 0 | 2 | 3 | 0 % |

## Lectura

- **Celda intensa a 55 dBZ (valor actual)**: 9 de cada 10 ubicaciones no habrían recibido nada, y
  la que más, 9 avisos. A 50 dBZ avisa el 38 % y una de cada diez recibe 5 o más. A 45 dBZ empieza
  a haber ubicaciones que chocan con el tope de 20.
- **Celda acercándose a 50 dBZ (valor actual)**: el 40 % habría recibido alguno. Es claramente más
  sensible que «celda intensa» a 55.
- **Mesociclón a rango 5 (valor actual)**: bajar a 3 o a 1 no cambia nada, porque ningún mesociclón
  con rango en los datos quedó por debajo de 5. El primer corte que filtra es 7.
- **Radar completo**: a 50 dBZ, 7 de los 11 radares habrían agotado el tope de 20. Quien elija
  «radar completo» debería partir de 55 o 60.
- **Tornado**: sin casos ese día. No hay evidencia sobre su frecuencia.
- **Varios radares sobre el mismo punto**: la misma tormenta vista por dos radares da dos avisos,
  porque cada uno la numera por su cuenta. El efecto es pequeño (máximo de 16 frente a 12). Se
  mantiene así: atar la regla al radar más cercano la dejaría ciega cuando ese radar se cae.

## Qué tiene que decidir el experto

| Aviso | Valor actual | Propuesta | Confirmado |
|---|---|---|---|
| Celda intensa | 55 dBZ | mantener | pendiente |
| Celda acercándose | 50 dBZ | subir a 55, igual que «celda intensa» | pendiente |
| Mesociclón | rango 5 | mantener | pendiente |
| Radio | 30 km | mantener | pendiente |
| Intervalo mínimo por celda | 30 min | mantener | pendiente |
| Tope diario por regla | 20 | mantener | pendiente |

Una pregunta aparte: el tope de 20 cuenta **todos** los avisos de la regla, también los de tornado.
En una regla ruidosa, un tornado que llegue como aviso número 21 no se envía. ¿Debe el tornado
saltarse el tope, como ya se salta las horas de silencio?
