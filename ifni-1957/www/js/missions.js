// Campaña. Las misiones son una recreación libre: lugares, fechas y unidades son históricos; el detalle táctico es inventado.
// Coordenadas en metros. El jugador avanza hacia -z. Tipos de fase: take (tomar posición), hold (resistir), ambush (emboscada), reach (llegar), nido (defender el fuerte con la ametralladora), tiradores (enemigos lejanos que hay que abatir con la mira), carga (enemigos que se echan encima).
const MISIONES = [
  {
    id: 'perimetro', estrellas: ['nadie', 'cabezas:4', 'tiempo'], tit: 'Sidi Ifni: el perímetro', dato: 'Sidi Ifni · noche del 23 de noviembre de 1957',
    parte: ['Las bandas del Ejército de Liberación han cortado las líneas telefónicas y atacan de noche la capital y los puestos del interior.',
      'Tu sección de la VI Bandera cubre un tramo del perímetro. Aguanta el parapeto y después desaloja la loma desde la que os baten.'],
    historia: 'El ataque general empezó la noche del 23 de noviembre de 1957. La capital resistió, pero casi todos los puestos del interior quedaron cercados. La VI Bandera de la Legión había embarcado en Ceuta el 6 de noviembre.',
    noche: true, mar: true, amp: 4, seed: 1.7, inicio: [0, 200], aliados: 5,
    bumps: [[-20, 20, 45, 9], [70, 120, 60, 5], [-90, 150, 50, 4]],
    fases: [
      { tipo: 'hold', x: 0, z: 165, t: 110, cada: 13, n: 3, nom: 'Aguanta el parapeto' },
      { tipo: 'take', x: -20, z: 20, n: 8, pos: 'trinchera', nom: 'Desaloja la trinchera de la loma' }
    ]
  },
  {
    id: 'salto', estrellas: ['aterrizaje:40', 'nadie', 'tiempo'], tit: 'Salto sobre Tiliuin', dato: 'Tiliuin · 29 de noviembre de 1957',
    parte: ['Tiliuin lleva días cercado y por tierra no se llega a tiempo. Saltas con la 7.ª Compañía de la Agrupación de Banderas Paracaidistas desde un Junkers a muy poca altura.',
      'Luz verde sobre la zona de salto: pulsa FUEGO para saltar. La campana se abre sola; guíala con el joystick y dispara desde el aire. En tierra, limpia la zona y entra en el fuerte.'],
    historia: 'El 29 de noviembre de 1957 unos 75 paracaidistas saltaron sobre Tiliuin en la operación Pañuelo, el primer salto de guerra del Ejército español, y reforzaron la guarnición cercada hasta que llegó la columna de socorro.',
    amp: 6, seed: 5.3, inicio: [0, 250], aliados: 6, fuerte: [0, -150],
    salto: { alt: 125, zVerde: 140, zMin: -20 },
    bumps: [[30, -20, 40, 6], [-80, 60, 50, 9], [90, 120, 50, 8], [0, -150, 50, 4]],
    fases: [
      { tipo: 'take', x: 30, z: -20, n: 9, pos: 'rocas', nom: 'Limpia los peñascos de la zona de salto' },
      { tipo: 'reach', x: 0, z: -141, nom: 'Entra en el fuerte' }
    ]
  },
  {
    id: 'asedio', estrellas: ['muro', 'sinCurar', 'cabezas:25'], tit: 'Tiliuin: el asedio', dato: 'Tiliuin · 30 de noviembre - 2 de diciembre de 1957',
    parte: ['El fuerte aguanta con los tiradores de la guarnición y los paracaidistas recién llegados. Las bandas atacan a oleadas desde las lomas.',
      'Te toca la ametralladora ALFA de la muralla norte. Tira en ráfagas cortas para que no se caliente el cañón y que nadie llegue al pie del muro hasta que asome la columna.'],
    historia: 'La guarnición de Tiliuin resistió el cerco desde el 23 de noviembre. El 3 de diciembre llegó por tierra la VI Bandera de la Legión, que rompió el cerco y evacuó el puesto.',
    amp: 6, seed: 7.7, inicio: [0, -74.2], aliados: 4, fuerte: [0, -60], nido: true, valorBaja: 0.45,
    bumps: [[0, -60, 45, 3], [-80, -200, 60, 10], [70, -230, 60, 9]],
    fases: [
      { tipo: 'nido', x: 0, z: -74.2, t: 150, cada: 9, n: 4, nom: 'Defiende la muralla' }
    ]
  },
  {
    id: 'marcha', estrellas: ['nadie', 'cabezas:4', 'tiempo'], tit: 'La marcha hacia Tiliuin', dato: 'Territorio de Ifni · 1-3 de diciembre de 1957',
    parte: ['El puesto de Tiliuin sigue cercado, ahora con los paracaidistas dentro. Hay que llegar por tierra y romper el cerco.',
      'La columna avanza por pistas de montaña. Vigila las crestas: cada barranco es una emboscada posible.'],
    historia: 'El 29 de noviembre los paracaidistas saltaron sobre Tiliuin (operación Pañuelo), el primer salto de guerra del Ejército español. La columna de socorro de la VI Bandera tuvo que abrirse paso por tierra.',
    amp: 9, seed: 4.2, inicio: [0, 230], aliados: 5, avion: 1,
    bumps: [[-75, 130, 45, 11], [80, 60, 50, 12], [-70, -20, 50, 10], [10, -130, 40, 12], [0, 100, 40, -5], [0, 0, 40, -5]],
    fases: [
      { tipo: 'ambush', x: 5, z: 130, n: 7, nom: 'Sigue la pista' },
      { tipo: 'ambush', x: -5, z: 20, n: 9, nom: 'Cruza el barranco' },
      { tipo: 'tiradores', x: 0, z: -60, n: 4, nom: 'Abate a los tiradores de la cresta' },
      { tipo: 'take', x: 10, z: -130, n: 9, pos: 'rocas', contra: 5, nom: 'Toma el collado' }
    ]
  },
  {
    id: 'tiliuin', estrellas: ['civiles', 'nadie', 'tiempo'], tit: 'Tiliuin: romper el cerco', dato: 'Tiliuin · 3 de diciembre de 1957',
    parte: ['El fuerte está a la vista. Las bandas dominan dos cotas que cierran el paso.',
      'Tómalas una tras otra y enlaza con la guarnición. Tienes una pasada de la aviación: úsala sobre la posición más dura.'],
    historia: 'El 3 de diciembre de 1957 la VI Bandera rompió el cerco de Tiliuin. El fuerte se destruyó y se abandonó; la columna regresó con los sitiados a Sidi Ifni.',
    amp: 8, seed: 2.9, inicio: [0, 235], aliados: 6, avion: 1, fuerte: [0, -165],
    bumps: [[-50, 95, 38, 12], [45, -15, 40, 13], [0, -165, 55, 6]],
    fases: [
      { tipo: 'take', x: -50, z: 95, n: 8, pos: 'morabito', nom: 'Toma el morabito' },
      { tipo: 'take', x: 45, z: -15, n: 10, pos: 'aldea', contra: 5, nom: 'Limpia el aduar' },
      { tipo: 'take', x: 0, z: -112, n: 8, nom: 'Enlaza con el fuerte' }
    ]
  },
  {
    id: 'telata', estrellas: ['nadie', 'cabezas:4', 'sinCurar'], tit: 'Telata: el puesto cercado', dato: 'Telata · madrugada del 23 de noviembre de 1957',
    parte: ['De madrugada las bandas atacan el puesto de Telata con fusilería, ametralladoras y morteros. Estás con la guarnición.',
      'Aguanta tras los sacos el primer ataque, calla a los tiradores de las lomas y rechaza el asalto final al puesto.'],
    historia: 'El puesto de Telata fue atacado en la madrugada del 23 de noviembre de 1957 y resistió once días con poca agua, comida y munición, hasta que llegaron fuerzas de socorro. Esta misión es una recreación libre de aquel cerco.',
    noche: true, amp: 6, seed: 18.3, inicio: [0, 200], aliados: 5,
    bumps: [[-60, 60, 50, 9], [70, 40, 55, 10], [0, -40, 60, 12]],
    fases: [
      { tipo: 'hold', x: 0, z: 165, t: 100, cada: 12, n: 3, nom: 'Aguanta el ataque de madrugada' },
      { tipo: 'tiradores', x: 0, z: 60, n: 4, nom: 'Calla a los tiradores de las lomas' },
      { tipo: 'carga', x: 0, z: 150, n: 9, nom: 'Rechaza el asalto al puesto' }
    ]
  },
  {
    id: 'tiugsa', estrellas: ['nadie', 'cabezas:4', 'tiempo'], tit: 'Operación Gento: Tiugsa', dato: 'Camino de Tiugsa · diciembre de 1957',
    parte: ['Después de Tiliuin y Telata quedan otros puestos cercados. La Bandera Paracaidista marcha a liberar Tiugsa.',
      'A pocos kilómetros del puesto la pista entra en un barranco. Sal de la emboscada, desaloja a los que dominan las alturas y entra en Tiugsa.'],
    historia: 'En la operación Gento, a primeros de diciembre de 1957, la I Bandera Paracaidista con un tabor de Tiradores de Ifni marchó a liberar Tiugsa, y la II Bandera Paracaidista el puesto de Tenín de Amel-lu. Los detalles de esta misión son una recreación libre.',
    amp: 8, seed: 23.9, inicio: [0, 235], aliados: 6, avion: 1, fuerte: [0, -170],
    bumps: [[-70, 130, 45, 11], [80, 120, 50, 10], [-30, 20, 40, 13], [0, -170, 55, 5]],
    fases: [
      { tipo: 'ambush', x: 0, z: 125, n: 10, nom: 'Sal de la emboscada del barranco' },
      { tipo: 'take', x: -30, z: 20, n: 10, pos: 'rocas', contra: 4, nom: 'Desaloja las alturas' },
      { tipo: 'reach', x: 0, z: -156, nom: 'Entra en Tiugsa' }
    ]
  },
  {
    id: 'tenin', estrellas: ['convoy:70', 'nadie', 'rescates'], tit: 'La evacuación de Tenín', dato: 'De Tenín de Amel-lu a Sidi Ifni · diciembre de 1957',
    parte: ['Tenín se abandona. En los camiones van los soldados de la guarnición, los heridos y las familias: mujeres y niños.',
      'Vas en la escolta. Los camiones solo avanzan sin fuego: abre cada emboscada, rechaza a los que se echan encima y que nadie se quede en la pista.'],
    historia: 'Liberado el puesto de Tenín de Amel-lu, su guarnición y los civiles se evacuaron por tierra protegidos por los paracaidistas, con heridos, mujeres y niños en la columna. Esta misión es una recreación libre de aquella marcha.',
    amp: 9, seed: 27.1, inicio: [0, 225], aliados: 6, convoy: true, avion: 1, clima: 'atardecer',
    bumps: [[-70, 140, 45, 10], [75, 50, 50, 12], [-75, -40, 50, 11], [70, -120, 45, 12], [0, -205, 40, 5]],
    fases: [
      { tipo: 'ambush', x: 0, z: 140, n: 8, nom: 'Abre paso a la columna' },
      { tipo: 'carga', x: 0, z: 90, n: 8, nom: 'Rechaza a los que cargan contra los camiones' },
      { tipo: 'tiradores', x: 0, z: 10, n: 4, nom: 'Abate a los tiradores de la cresta' },
      { tipo: 'ambush', x: 0, z: -80, n: 10, nom: 'Cruza el último barranco' },
      { tipo: 'reach', x: 0, z: -205, nom: 'Lleva la columna al llano' }
    ]
  },
  {
    id: 'repliegue', estrellas: ['nadie', 'cabezas:4', 'sinCurar'], tit: 'El repliegue', dato: 'De Tiliuin a Sidi Ifni · 5 de diciembre de 1957',
    parte: ['La columna vuelve a la capital con la guarnición y los civiles rescatados. Tu sección va en retaguardia.',
      'Abre paso, y cuando la columna cruce el collado, aguanta allí hasta que haya pasado el último hombre.'],
    historia: 'La columna con los sitiados de Tiliuin y la VI Bandera llegó a Sidi Ifni el 5 de diciembre (alguna fuente da el 6). En toda la campaña la bandera tuvo 6 muertos y 49 heridos.',
    amp: 9, seed: 6.1, inicio: [0, 230], aliados: 5, clima: 'atardecer',
    bumps: [[70, 140, 45, 10], [-70, 40, 50, 11], [0, -60, 35, 7], [80, -140, 50, 9]],
    fases: [
      { tipo: 'ambush', x: 0, z: 140, n: 8, nom: 'Abre paso a la columna' },
      { tipo: 'carga', x: 0, z: 60, n: 7, nom: 'Rechaza la carga' },
      { tipo: 'hold', x: 0, z: -60, t: 120, cada: 11, n: 3, nom: 'Aguanta el collado' },
      { tipo: 'reach', x: 0, z: -210, nom: 'Alcanza a la columna' }
    ]
  },
  {
    id: 'convoy', estrellas: ['convoy:70', 'nadie', 'tiempo'], tit: 'El convoy', dato: 'Pistas del interior de Ifni · diciembre de 1957',
    parte: ['Los puestos del interior se evacúan uno a uno. Tres camiones con heridos, munición y agua vuelven a la capital por una pista de montaña.',
      'Tu sección va a pie por delante. Los camiones solo avanzan cuando no hay fuego: limpia cada emboscada deprisa, porque mientras dure el tiroteo el convoy sufre.'],
    historia: 'En diciembre de 1957 las columnas españolas socorrieron y evacuaron los puestos cercados del interior (Tiliuin, Telata, Tiugsa, Tenin...) y regresaron a Sidi Ifni por pistas batidas desde las alturas. Esta misión es una recreación libre de aquellas marchas.',
    amp: 9, seed: 11.3, inicio: [0, 225], aliados: 6, convoy: true, avion: 1,
    bumps: [[-70, 150, 45, 11], [75, 70, 50, 12], [-75, -20, 50, 11], [70, -110, 45, 12], [0, -200, 40, 5]],
    fases: [
      { tipo: 'ambush', x: 0, z: 140, n: 7, nom: 'Abre paso al convoy' },
      { tipo: 'ambush', x: 0, z: 30, n: 9, nom: 'Cruza la vaguada' },
      { tipo: 'tiradores', x: 0, z: -40, n: 5, nom: 'Abate a los tiradores que baten la pista' },
      { tipo: 'ambush', x: 0, z: -90, n: 10, nom: 'Despeja el collado' },
      { tipo: 'reach', x: 0, z: -205, nom: 'Lleva el convoy al llano' }
    ]
  },
  {
    id: 'cotas', estrellas: ['civiles', 'nadie', 'tiempo'], tit: 'Ampliar el perímetro', dato: 'Alrededores de Sidi Ifni · enero-febrero de 1958',
    parte: ['Con los puestos del interior evacuados, toca alejar al enemigo de la capital.',
      'Tres cotas fortificadas, muchas armas automáticas. Avanza de parapeto en parapeto y no malgastes munición.'],
    historia: 'A comienzos de 1958 varias operaciones consolidaron un perímetro defensivo alrededor de Sidi Ifni. España conservó solo la capital y su entorno hasta la retrocesión del territorio a Marruecos en 1969.',
    amp: 8, seed: 8.4, inicio: [0, 240], aliados: 6, avion: 1, clima: 'siroco',
    bumps: [[40, 120, 38, 12], [-55, 0, 42, 14], [30, -130, 45, 15]],
    fases: [
      { tipo: 'take', x: 40, z: 120, n: 10, pos: 'trinchera', nom: 'Asalta la trinchera' },
      { tipo: 'carga', x: 0, z: 70, n: 8, nom: 'Rechaza la carga' },
      { tipo: 'take', x: -55, z: 0, n: 12, pos: 'aldea', nom: 'Toma el aduar fortificado' },
      { tipo: 'tiradores', x: 0, z: -70, n: 5, nom: 'Abate a los tiradores de la cota' },
      { tipo: 'take', x: 30, z: -130, n: 13, contra: 6, nom: 'Toma la cota principal' }
    ]
  },
  {
    id: 'edchera', estrellas: ['nadie', 'cabezas:6', 'sinCurar'], epilogo: true, tit: 'La emboscada de Edchera', dato: 'Sáhara español, Saguia el Hamra · 13 de enero de 1958',
    parte: ['Otro frente, otra bandera. Un reconocimiento de la Legión sale de El Aaiún hacia Edchera y cae en una emboscada en el cauce seco de la Saguia.',
      'Sal de la emboscada, resiste donde te pille y limpia el cauce.'],
    historia: 'El combate de Edchera, el 13 de enero de 1958, fue el más duro de la Legión en esta guerra, con decenas de muertos y heridos (XIII Bandera según la mayoría de las fuentes). El brigada Fadrique Castromonte y el legionario Maderal Oleaga recibieron a título póstumo las últimas Laureadas de San Fernando concedidas.',
    desierto: true, amp: 3, seed: 3.3, inicio: [0, 230], aliados: 6,
    bumps: [[0, -110, 70, -7], [-120, -110, 70, -6], [120, -110, 70, -6], [60, 60, 30, 4], [-50, 20, 30, 4]],
    fases: [
      { tipo: 'ambush', x: 0, z: 120, n: 11, nom: 'Sal de la emboscada' },
      { tipo: 'carga', x: 0, z: 80, n: 8, nom: 'Rechaza la carga' },
      { tipo: 'hold', x: -10, z: 30, t: 110, cada: 10, n: 3, nom: 'Resiste en las dunas' },
      { tipo: 'take', x: 0, z: -110, n: 13, pos: 'rocas', nom: 'Limpia el cauce' }
    ]
  },
  {
    id: 'jeeps', estrellas: ['caravana', 'tiempo', 'salud:50'], epilogo: true, tit: 'Patrulla en jeep', dato: 'Pistas de la Saguia el Hamra · febrero de 1958',
    parte: ['Antes de que entren los carros hay que reconocer la pista y abrirla. Dos jeeps con ametralladora, cuatro legionarios y mucha arena por delante.',
      'Conduces tú: joystick para acelerar y girar, y AMETR. dispara la ametralladora adonde mires. Un jeep parado es un blanco fácil; a toda velocidad cuesta mucho acertarte. En cada emboscada hay un camión con ametralladora: destrúyelo para abrir paso. Limpia el puesto que cierra la pista, caza a los camiones que huyen y llega al punto de reunión.'],
    historia: 'En el Sáhara las distancias obligaron a motorizar todo lo posible: jeeps, camiones y carros ligeros abrían y vigilaban las pistas entre El Aaiún, Edchera y Villa Bens. Esta etapa es una recreación libre de aquellas patrullas motorizadas de la operación Teide.',
    desierto: true, amp: 3, seed: 21.7, inicio: [0, 240], aliados: 0, carro: true, jeep: true, par: 210,
    bumps: [[-70, 150, 45, 6], [75, 60, 50, 7], [-70, -40, 50, 6], [70, -140, 45, 7], [0, -215, 40, 3]],
    fases: [
      { tipo: 'ambush', x: 0, z: 150, n: 8, nom: 'Cruza la primera emboscada' },
      { tipo: 'ambush', x: 0, z: 50, n: 9, nom: 'Pisa a fondo por la vaguada' },
      { tipo: 'take', x: 0, z: -50, n: 10, nom: 'Limpia el puesto que cierra la pista' },
      { tipo: 'ambush', x: 0, z: -140, n: 10, nom: 'Última emboscada antes del llano' },
      { tipo: 'caravana', x: 75, z: -150, de: [75, -150], a: [-130, -250], n: 4, vel: 5, nom: 'Huyen en camiones: dales caza antes de que se escapen' },
      { tipo: 'reach', x: 0, z: -220, nom: 'Llega al punto de reunión' }
    ]
  },
  {
    id: 'tafudart', estrellas: ['civiles', 'nadie', 'tiempo'], epilogo: true, tit: 'Los carros de Tafudart', dato: 'Sáhara español, Saguia el Hamra · febrero de 1958',
    parte: ['Operación Teide: españoles y franceses barren el Sáhara. Con la Legión avanzan los carros ligeros M-24 del Regimiento de Caballería Pavía, desembarcados en Villa Bens.',
      'Mandas una sección de tres M-24 que apoya a la II Bandera. Primero los puestos avanzados; después, cruzando el cauce seco, el poblado fortificado de Tafudart: tapias de adobe, torres y una alcazaba. Bate los muros con el cañón, usa la ametralladora contra los que salgan a campo abierto y no dejes atrás a los legionarios. Ojo con los equipos contracarro marcados: no te quedes parado delante de ellos.'],
    historia: 'En la operación Teide-Écouvillon (10-25 de febrero de 1958) las tropas españolas y francesas expulsaron del Sáhara al Ejército de Liberación. Los carros M-24 del Regimiento Pavía, únicos carros de combate españoles de toda la campaña, apoyaron con su fuego a la Legión en el ataque a Tafudart. En el territorio de Ifni no llegó a combatir ningún carro.',
    desierto: true, amp: 3, seed: 9.6, inicio: [0, 235], aliados: 8, carro: true,
    bumps: [[-45, 120, 36, 5], [0, 20, 200, -3], [0, -150, 70, 5], [-120, -40, 60, 7], [120, 30, 60, 6], [60, 150, 40, 4]],
    fases: [
      { tipo: 'take', x: -45, z: 120, n: 14, nom: 'Bate los puestos avanzados' },
      { tipo: 'take', x: 0, z: -150, n: 26, poblado: true, nom: 'Asalta el poblado de Tafudart' }
    ]
  },
  {
    id: 'buchon1', estrellas: ['caravana', 'avion', 'tiempo'], epilogo: true, tit: 'Buchones sobre la Saguia', dato: 'Aeródromo de El Aaiún · febrero de 1958',
    parte: ['El 71 Escuadrón ha llegado a África con sus Hispano HA-1112 «Buchón». No hay aviación enemiga: vuestro trabajo es el ataque a tierra.',
      'Pulsa GAS y el avión despega solo. En el aire, el joystick hacia arriba sube y hacia los lados gira. Bate las dos posiciones que frenan a la columna y vuelve a tomar tierra: cañones de 20 mm con CAÑÓN y cohetes de 80 mm con COHETE. Entre una y otra saldrá un convoy de camiones: cázalo antes de que escape. No bajes demasiado sobre el enemigo: sus ametralladoras tiran a todo lo que vuela.'],
    historia: 'El 71 Escuadrón, con cazas Hispano Aviación HA-1112-M1L «Buchón», salió hacia África el 30 de enero de 1958 y operó desde Gando y El Aaiún. Sin aviación enemiga, los Buchones se emplearon en ataque a tierra con sus cañones de 20 mm y cohetes de 80 mm.',
    desierto: true, amp: 2, seed: 12.4, inicio: [120, 250], aliados: 0, caza: true, pista: { x: 120, z0: 255, z1: 40 },
    bumps: [[-60, 40, 45, 6], [-20, -170, 55, 7], [120, 150, 90, -2]],
    fases: [
      { tipo: 'take', x: -60, z: 40, n: 9, pos: 'trinchera', nom: 'Destruye el campamento de la trinchera' },
      { tipo: 'caravana', x: -135, z: 170, de: [-135, 170], a: [-95, -250], n: 5, nom: 'Convoy enemigo en marcha: destruye los camiones antes de que escapen' },
      { tipo: 'take', x: -20, z: -170, n: 11, pos: 'rocas', nom: 'Destruye el campamento de los peñascos' },
      { tipo: 'aterriza', x: 120, z: 240, nom: 'Vuelve al aeródromo y toma tierra' }
    ]
  },
  {
    id: 'buchon2', estrellas: ['civiles', 'caravana', 'avion'], epilogo: true, tit: 'Apoyo a la columna', dato: 'Sáhara español · febrero de 1958',
    parte: ['La columna de la Legión está detenida ante un poblado fortificado. Piden fuego desde el aire.',
      'Tres objetivos: los puestos avanzados, la trinchera y el poblado. En el poblado hay casas con civiles: bate los parapetos y las torres, no las casas. Te quedan ocho cohetes; adminístralos.'],
    historia: 'En la operación Teide (febrero de 1958) la aviación española apoyó el avance de las columnas en el Sáhara. Las aeronaves, veteranas de otra época, volvían a menudo con impactos de fusilería recibidos en los vuelos rasantes.',
    desierto: true, amp: 2, seed: 15.8, inicio: [-120, 250], aliados: 0, caza: true, pista: { x: -120, z0: 255, z1: 40 },
    bumps: [[40, 90, 40, 5], [-40, -40, 45, 5], [30, -170, 70, 6], [-120, 150, 90, -2]],
    fases: [
      { tipo: 'take', x: 40, z: 90, n: 8, nom: 'Bate los puestos avanzados' },
      { tipo: 'take', x: -40, z: -40, n: 10, pos: 'trinchera', nom: 'Bate la trinchera' },
      { tipo: 'take', x: 30, z: -170, n: 14, poblado: true, nom: 'Bate el poblado sin tocar las casas' },
      { tipo: 'caravana', x: 60, z: -200, de: [60, -200], a: [135, 160], n: 6, nom: 'Huyen del poblado en camiones: córtales la retirada' },
      { tipo: 'aterriza', x: -120, z: 240, nom: 'Vuelve al aeródromo y toma tierra' }
    ]
  },
  {
    id: 'ultima', extra: true, infinito: true, estrellas: [], tit: 'Última posición', dato: 'Un parapeto cualquiera del territorio de Ifni',
    parte: ['No hay columna que esperar. Oleada tras oleada, las bandas vienen a por tu parapeto.',
      'Aguanta tras los sacos todo lo que puedas. Cada tres oleadas llegan munición, una venda y una granada. ¿Hasta dónde llegas?'],
    historia: 'Modo de supervivencia, sin base histórica concreta.',
    amp: 5, seed: 13.1, inicio: [0, 200], aliados: 4, clima: 'atardecer',
    bumps: [[-50, 60, 50, 8], [60, 40, 55, 9], [0, -30, 60, 11]],
    fases: [{ tipo: 'hold', infinito: true, x: 0, z: 165, t: 99999, cada: 12, n: 3, nom: 'Aguanta la posición' }]
  },
  {
    id: 'ifni2027', extra: true, infinito: true, centinela: true, moderno: true, rec: 'c2027', estrellas: [], tit: 'CEUTA 2027', dato: 'Ficción · la valla de Ceuta, año 2027', frontera: true,
    parte: ['Año 2027, ficción: fuerzas regulares cruzan la valla de Ceuta y la Legión defiende el puesto fronterizo. Vienen por la valla a decenas, en un frente ancho. En los sacos hay tres ametralladoras pesadas fijas (marca amarilla): dos las sirven tus legionarios y la del centro es tuya; ponte en ella y FUEGO, que no gasta munición. Gírate tú con el teléfono para mirar (o arrastra con el pulgar), encara al enemigo y dispara. Puedes moverte por el puesto con el joystick, pero no te alejes de los sacos.',
      'Las flechas rojas de los lados te dicen por dónde vienen. Tienes fusil y ametralladora ligera (botón ARMA), y puedes pedir MORTERO y apoyo AÉREO sobre el grupo enemigo más numeroso. Cada dos oleadas llegan drones de ataque: derríbalos a tiros antes de que caigan sobre el puesto. Son ocho oleadas: si rechazas la octava, has ganado. Entre oleada y oleada hay un respiro, y llegan refuerzos, munición y más apoyos.',
      'Juega de pie o en una silla giratoria y mira antes a tu alrededor: necesitas sitio para girar.'],
    historia: 'Escenario de ficción: no ha ocurrido ni describe planes reales de ningún ejército.',
    amp: 4, seed: 21.7, inicio: [0, 0], aliados: 12, clima: 'atardecer',
    bumps: [[0, 0, 40, 7], [-90, 120, 50, 6], [100, -130, 55, 7]],
    fases: [{ tipo: 'hold', infinito: true, centinela: true, x: 0, z: 0, t: 99999, cada: 12, n: 3, olas: 8, frontera: true, nom: 'Defiende el puesto' }]
  },
  {
    id: 'ceuta_carros', extra: true, ceuta: true, moderno: true, estrellas: ['nadie', 'tiempo', 'salud:50'], tit: 'Ceuta 2027: carros en la frontera', dato: 'Ficción · al sur de la valla, año 2027',
    parte: ['Ficción, año 2027. Una sección de carros enemiga avanza hacia la valla. Mandas tres carros de combate que salen a su encuentro.',
      'Primero los carros: están marcados en rojo y hacen falta dos impactos directos de CAÑÓN para destruir cada uno. No te quedes parado, que a un carro quieto le aciertan antes. Después, bate la posición de lanzadores que cubrían: es un objetivo militar, sin población.'],
    historia: 'Escenario de ficción: no ha ocurrido ni describe planes reales de ningún ejército.',
    desierto: true, amp: 3, seed: 31.3, inicio: [0, 235], aliados: 6, carro: true,
    bumps: [[0, 60, 200, -2], [-110, -30, 60, 6], [115, 20, 60, 6], [0, -160, 70, 5]],
    fases: [
      { tipo: 'carros', x: 0, z: 20, n: 4, nom: 'Destruye los carros enemigos' },
      { tipo: 'take', x: 0, z: -70, n: 14, pos: 'aldea', nom: 'Bate las casas fortificadas del cruce' },
      { tipo: 'take', x: 0, z: -175, n: 14, pos: 'trinchera', nom: 'Bate la posición de lanzadores' }
    ]
  },
  {
    id: 'ceuta_incursion', extra: true, ceuta: true, moderno: true, estrellas: ['nadie', 'cabezas:4', 'tiempo'], tit: 'Ceuta 2027: incursión', dato: 'Ficción · al otro lado de la valla, año 2027',
    parte: ['Ficción, año 2027. Los drones salen de una base de lanzamiento a pocos kilómetros de la valla. Tu sección cruza de noche para dejarla fuera de servicio.',
      'Dos objetivos militares, sin población: primero el puesto de guardia de los peñascos, después la base de lanzamiento atrincherada. Llevas fusil y ametralladora ligera, y puedes pedir MORTERO y apoyo AÉREO sobre el grupo enemigo más numeroso.'],
    historia: 'Escenario de ficción: no ha ocurrido ni describe planes reales de ningún ejército.',
    amp: 4, seed: 33.9, inicio: [0, 235], aliados: 8, clima: 'noche',
    bumps: [[-30, 90, 40, 6], [20, -110, 60, 7], [-110, -20, 50, 6], [110, 40, 50, 6]],
    fases: [
      { tipo: 'take', x: -30, z: 90, n: 9, pos: 'rocas', nom: 'Toma el puesto de guardia' },
      { tipo: 'take', x: 20, z: -110, n: 15, pos: 'trinchera', contra: 5, nom: 'Asalta la base de lanzamiento' }
    ]
  },
  {
    id: 'ceuta_urbano', extra: true, ceuta: true, moderno: true, estrellas: ['civiles', 'nadie', 'tiempo'], tit: 'Tánger 2027: asalto urbano', dato: 'Ficción · del Zoco Grande al puerto por la medina, año 2027',
    parte: ['Ficción, año 2027. La guarnición enemiga se ha hecho fuerte en la medina. Tu sección entra por el Zoco Grande con dos carros detrás y baja hasta el puerto por la Rue Siaghine y el Zoco Chico. El trazado de calles y plazas es el real.',
      'Cinco objetivos: el Zoco Grande, dos tramos de la Rue Siaghine, el Zoco Chico y la bajada al puerto. Avanza de barricada en barricada y toma las casas marcadas, una a una: acércate a la puerta, pulsa ABRIR y entra. Las de dos alturas tienen escalera al fondo y puede haber gente arriba. Las demás casas también se abren. Dentro puede haber soldados, pero también vecinos: a los civiles ni tocarlos, y cada civil muerto se sanciona. Los carros baten las barricadas desde atrás; el LANZACOHETES también sirve. Al fondo está el puesto de mando.'],
    historia: 'Escenario de ficción: no ha ocurrido ni describe planes reales de ningún ejército. Plano de calles: © colaboradores de OpenStreetMap (ODbL).',
    amp: 0.06, seed: 35.7, inicio: [78, 240], aliados: 14, carrosApoyo: 2, mapa: 'tanger', puerto: [-46.5, -165],
    bumps: [],
    fases: [
      { tipo: 'take', x: 45, z: 190, n: 20, pos: 'trinchera', nom: 'Cruza el Zoco Grande hasta la puerta de Bab Al Fahs' },
      { tipo: 'take', x: -10.5, z: 124, cara: 0.274, n: 26, pos: 'barrio', contra: 8, nom: 'Rue Siaghine: primer tramo, casa por casa' },
      { tipo: 'take', x: -35.5, z: 35, cara: 0.274, n: 28, pos: 'barrio', contra: 10, nom: 'Rue Siaghine: hasta el Zoco Chico' },
      { tipo: 'take', x: -60, z: -45, n: 24, pos: 'trinchera', contra: 12, nom: 'Toma el Zoco Chico' },
      { tipo: 'take', x: -46.5, z: -118, cara: 0, n: 30, pos: 'barrio', contra: 14, nom: 'Baja por la calle de la Marina hasta el puerto' }
    ]
  },
  {
    id: 'ceuta_aire', extra: true, ceuta: true, moderno: true, estrellas: ['avion', 'tiempo', 'salud:50'], tit: 'Ceuta 2027: combate aéreo', dato: 'Ficción · sobre el Estrecho, año 2027',
    parte: ['Ficción, año 2027. Tres F-16 enemigos entran hacia la plaza. Despegas con un caza de ala en delta para cortarles el paso.',
      'Pulsa GAS y el avión despega solo. Los cazas enemigos van marcados en rojo: CAÑÓN de cerca, o MISIL cuando tengas la cruz sobre uno. Si te tiran, vira fuerte. Después bate desde el aire la batería antiaérea y la base aérea de la que salieron: hangares, torre de control, depósitos de combustible, radar y cazas aparcados. Son objetivos militares, sin población. Luego vuelve a tomar tierra.'],
    historia: 'Escenario de ficción: no ha ocurrido ni describe planes reales de ningún ejército.',
    desierto: true, amp: 2, seed: 27.9, inicio: [120, 250], aliados: 0, caza: true, pista: { x: 120, z0: 255, z1: 40 },
    bumps: [[-40, -150, 55, 7], [120, 150, 90, -2]],
    fases: [
      { tipo: 'cazas', x: 0, z: -60, n: 3, nom: 'Derriba los cazas enemigos' },
      { tipo: 'take', x: -40, z: -150, n: 10, pos: 'trinchera', nom: 'Destruye la batería antiaérea' },
      { tipo: 'take', x: 78, z: -135, n: 10, pos: 'trinchera', base: true, nom: 'Destruye la base aérea enemiga' },
      { tipo: 'aterriza', x: 120, z: 240, nom: 'Vuelve a la base y toma tierra' }
    ]
  }
];


// Campañas: varias misiones seguidas, como etapas de una misma operación. Entre etapa y etapa se conservan la salud, las vendas y las granadas.
// «informe» es lo que cuenta el sargento antes de salir; «ordenes» resume qué hay que conseguir en cada etapa.
const CAMPANAS = [
  {
    id: 'socorro', tit: 'Socorro a Tiliuin', dato: 'Territorio de Ifni · 23 de noviembre - 3 de diciembre de 1957', sargento: 'Sargento Mendizábal',
    etapas: ['perimetro', 'salto', 'asedio', 'marcha', 'tiliuin'],
    informe: ['Legionarios, atentos. La noche del 23 de noviembre las bandas del Ejército de Liberación cortaron los teléfonos y atacaron Sidi Ifni y todos los puestos del interior. La capital aguanta, pero Tiliuin lleva días cercado, con sesenta hombres dentro.',
      'La operación tiene cinco tiempos. Primero aguantamos el perímetro esta noche. Después saltamos en paracaídas sobre Tiliuin y defendemos su muralla con la ametralladora. Y por último marchamos por la montaña, rompemos el cerco y sacamos de allí a la guarnición.',
      'De lejos os tirarán desde las crestas: cuerpo a tierra y mira. De cerca, casa por casa y con cuidado, que habrá civiles. Nadie se queda atrás.'],
    ordenes: ['Aguantar el parapeto y desalojar la trinchera de la loma', 'Saltar sobre Tiliuin, limpiar la zona de salto y entrar en el fuerte', 'Defender la muralla con la ametralladora hasta que llegue la columna', 'Abrirse paso por la montaña: emboscadas, tiradores y el collado', 'Tomar el morabito y el aduar, y enlazar con el fuerte']
  },
  {
    id: 'puestos', tit: 'Los puestos del interior', dato: 'Territorio de Ifni · 23 de noviembre - diciembre de 1957', sargento: 'Teniente de la Bandera Paracaidista',
    etapas: ['telata', 'tiugsa', 'tenin'],
    informe: ['Atentos. Tiliuin no era el único puesto cercado. Telata, Tiugsa, Tenín y otros llevan días aguantando con poca agua y menos munición.',
      'Tres tiempos. Primero, la madrugada en que atacaron Telata, con la guarnición. Después marchamos con la Bandera Paracaidista a liberar Tiugsa. Y por último sacamos de Tenín a la guarnición, a los heridos y a las familias.',
      'En la columna van mujeres y niños. Los camiones solo avanzan sin fuego: cuanto antes limpiéis cada emboscada, antes salimos de allí.'],
    ordenes: ['Aguantar el ataque, callar a los tiradores y rechazar el asalto', 'Salir de la emboscada, desalojar las alturas y entrar en Tiugsa', 'Escoltar la columna de evacuados hasta el llano']
  },
  {
    id: 'repliegue', tit: 'El camino de vuelta', dato: 'De Tiliuin a Sidi Ifni · diciembre de 1957 - febrero de 1958', sargento: 'Sargento Mendizábal',
    etapas: ['repliegue', 'convoy', 'cotas'],
    informe: ['Tiliuin está evacuado y volado. Ahora toca lo más difícil: volver. La columna lleva a la guarnición, a los heridos y a los civiles por pistas que el enemigo bate desde las alturas.',
      'Tres tiempos. Primero cubrimos la retaguardia de la columna, de emboscada en emboscada, hasta el collado. Después escoltamos el convoy de camiones: solo avanzan cuando no hay fuego. Y ya en la capital, ensanchamos el perímetro tomando las cotas que la dominan.',
      'Os cargarán a corta distancia y os tirarán desde lejos el mismo día. Munición hay la justa: recoged la de los caídos.'],
    ordenes: ['Cubrir la retaguardia, rechazar la carga y aguantar el collado', 'Escoltar los tres camiones hasta el llano sin que los destruyan', 'Tomar la trinchera, el aduar fortificado y la cota principal']
  },
  {
    id: 'sahara', tit: 'Sáhara: Edchera y los carros de combate', dato: 'Saguia el Hamra · enero - febrero de 1958', sargento: 'Sargento Ortega',
    etapas: ['edchera', 'jeeps', 'tafudart'],
    informe: ['Otro frente. Aquí no hay montaña: hay arena, dunas y el cauce seco de la Saguia el Hamra. El 13 de enero una bandera de la Legión cayó en una emboscada en Edchera y pagó muy cara la salida.',
      'Tres tiempos. Primero salimos de esa emboscada, resistimos en las dunas y limpiamos el cauce. Después, ya en febrero, una patrulla en jeep abre la pista a toda velocidad. Y por último volvemos con los carros M-24 del Pavía: batimos los puestos avanzados y asaltamos el poblado de Tafudart.',
      'En el poblado hay que registrar las casas. Con el cañón se abre brecha, pero no tiréis abajo una casa sin saber quién hay dentro.'],
    ordenes: ['Salir de la emboscada, rechazar la carga, resistir y limpiar el cauce', 'Patrulla en jeep: cruzar las emboscadas y abrir la pista', 'Con la sección de carros: batir los puestos avanzados y asaltar Tafudart']
  },
  {
    id: 'aire', tit: 'Alas sobre el Sáhara', dato: 'El Aaiún · febrero de 1958', sargento: 'Capitán jefe de patrulla',
    etapas: ['buchon1', 'buchon2'],
    informe: ['Señores, atentos. El 71 Escuadrón salió de la Península el 30 de enero con sus Buchones: célula de Messerschmitt, motor Merlin, dos cañones de veinte milímetros y ocho cohetes. Aquí no hay cazas enemigos. Nuestro trabajo es el ataque a tierra.',
      'Dos salidas. En la primera despegamos de El Aaiún y batimos dos posiciones que frenan a la columna. En la segunda apoyamos el asalto a un poblado fortificado. Y después hay que volver y tomar tierra.',
      'Entrad rasantes, tirad y salid. No os quedéis sobre el enemigo: tiran con todo lo que tienen y estos aviones ya no son jóvenes. Y ojo con el poblado, que hay civiles.'],
    ordenes: ['Despegar, batir la trinchera y los peñascos, y aterrizar', 'Batir los puestos avanzados, la trinchera y el poblado, y aterrizar']
  }
];
