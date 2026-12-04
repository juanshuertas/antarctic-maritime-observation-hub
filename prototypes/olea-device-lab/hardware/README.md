# OLEA Dock R1 · soporte ajustable de banco

Tres piezas FDM: base y dos mordazas deslizantes. El teléfono queda vertical sobre
las mordazas. Los contactos laterales llegan a 11 mm desde el apoyo; el respaldo
bajo central llega a 17 mm desde el apoyo. El centro inferior queda abierto entre
topes (44 mm nominales en la abertura mínima), con 15 mm sobre la placa base
en el eje central. Está pensado para ensayar un cable acodado, no uno recto:
verificar el acceso con el cable real. El conector no debe soportar el teléfono.
Comprobar que no queden tapados botones, micrófono, óptica, flash ni LiDAR. Uso
civil, fijo y en banco seco; no para inmersión, cargas, transporte ni plataformas.

## Envolvente y ajuste

| Característica | Nominal CAD | Objetivo de banco, pendiente de medición |
|---|---:|---|
| Base | 126 × 105 × 39 mm (losa de 7 mm) | Mesa horizontal, cuatro orificios Ø5,2 mm para fijación |
| Cada mordaza | 32 × 51 × 26 mm | Ø4,5 mm de paso para tornillos M4 |
| Abertura rígida | 64–96 mm | Teléfono con funda de **65–92 mm de ancho** y almohadillas laterales de 1 mm por lado |
| Hueco rígido de fondo | 19 mm | Teléfono con funda de **8–16 mm de grosor inferior**, ajustado con calces blandos |
| Alojamiento de tuerca | 7,35 mm entre caras × 3,3 mm de profundidad | Probar asiento con herraje real; tolerancia FDM pendiente |
| Contacto frontal | 7 mm de alto, limitado a dos esquinas bajas | Sin cargar la pantalla; calce sobre borde apto de una funda |

Medir ancho, grosor inferior, esquinas, botones, cámaras y radio de salida del cable
con el equipo y su funda. El resalte de cámara se mide aparte: debe quedar libre
del soporte y no entra en el grosor inferior. Los extremos de carrera no son margen
útil. No se garantiza compatibilidad con ningún equipo, funda gruesa ni plegable
sin ensayo. Probar primero una maqueta inerte de dimensiones equivalentes.

## Materiales por unidad

1. Una base, una mordaza derecha y una izquierda: Base_R1.stl,
   Mordaza_Derecha_R1.stl y Mordaza_Izquierda_R1.stl.
2. Cuatro tornillos M4 × 12 mm, cuatro arandelas M4 de diámetro exterior cercano a
   9 mm, cuatro tuercas hexagonales M4 (7 mm entre caras). Verificar con el herraje
   real que haya rosca suficiente y que nada sobresalga bajo la base; corregir
   con arandelas o longitud si es necesario. Apretar a mano, sin forzar.
3. Almohadillas removibles de silicona/EVA de 1 mm para los laterales y calces
   frontales/posteriores del grosor necesario para un pequeño juego. Pegar el
   calce al soporte, no al equipo; no ajustar a presión contra la pantalla.
4. Dos o cuatro fijaciones compatibles con la mesa y sus orificios, con arandelas
   amplias, o dos prensas de banco con protección. Las patas antideslizantes
   opcionales no sustituyen la fijación.
5. PETG comercial de control. Para una comparación circular, adquirir filamento
   comercial trazable con ficha técnica y evidencia de procedencia. Comparar por
   lote; no fundir plástico mezclado ni confundir «reciclado» con «reforzado».

Importar los STL al 100 %, en milímetros y con la cara inferior sobre el lecho.
Punto de partida no validado: capa 0,20 mm, cuatro perímetros y 30 % de relleno,
ajustados a la ficha de material y equipo. Calibrar antes con un cupón. Si el
tornillo no pasa sin fuerza, revisar escala y extrusión; cambiar los diámetros
en OpenSCAD solo después de medir. El relleno no valida resistencia.

## Reproducir mallas y validación

Abrir dock.scad en OpenSCAD, seleccionar pieza = base, derecha o izquierda en
los parámetros, renderizar (F6) y exportar cada STL en formato binario. La opción
montaje es solo para inspección; ancho_celular solo cambia esa vista. Luego correr
desde esta carpeta en PowerShell:

    py validar_cad.py

Se ejecutó OpenSCAD y se verificaron las tres mallas cerradas, una componente
conectada por pieza, orientación de aristas, dimensiones y un muestreo de paso
del vástago M4 en 17 posiciones por mordaza. No se ha impreso ni medido fuerza,
estabilidad, ajuste de fundas o interferencias con la cámara en un teléfono real.
Ver resultado_cad.json.

## Pruebas físicas pendientes, en orden

1. **Base fijada y herraje real:** comprobar que las tuercas asientan, que los
   cuatro tornillos pasan sin fuerza y que las mordazas mantienen posición.
   Medir holgura y recorrido. Detener ante fisura, deformación o borde cortante.
2. **Maquetas:** probar tres bloques inertes con masa y esquinas equivalentes a
   los equipos previstos, anchos 65/78/92 mm y grosores 8/12/16 mm respectivamente.
   Validar que una pulsación ligera típica de uso no los hace oscilar o salir.
   Detener si se afloja un elemento; no aplicar fuerza sobre un teléfono.
3. **Móvil:** con calces ajustados, revisar las ópticas, flash, botones, sonido
   y cable sin tensión. Comparar fotos de una escena estática con el mismo equipo
   sin soporte para verificar viñeteo, especialmente en ultra gran angular.
4. **Comparación circular:** imprimir tres unidades de control y tres por lote
   reciclado; registrar origen, perfil, dimensiones, masa, defectos, resultado
   y revisión. Una pieza que luzca bien no acredita seguridad ni inmersión.
