# Карта проекта (отдай агенту вместе с задачей)

Все файлы js/ — обычные <script>, общая глобальная область: переменные (scene, player, anim, STATE, PHYS, GUN…)
видны из любого файла. Порядок загрузки — в index.html, менять нельзя.

| Файл | Что внутри |
|---|---|
| index.html | стили (токены в :root), HTML-интерфейс, лобби (#start / #lobbyPanel), подключение скриптов |
| js/01_scene.js | CFG, COLORS, renderer, scene, camera, свет, пол |
| js/02_character.js | модель персонажа (player, J, parts), текстура головы |
| js/03_animations.js | Animator, клипы, ANIMS (ходьба, бег, удары, прыжок) |
| js/04a_smoke.js | дым (smoke) |
| js/04b_combatfx.js | эффекты боя (combatFX: шлейфы, волны, искры) |
| js/04c_speedlines.js | speedLines |
| js/04d_blood.js | BLOOD — кровь, раны, пятна на полу |
| js/05_state_inventory.js | STATE (HP), INVENTORY (хотбар) |
| js/05_0_physics.js | PHYS — мир cannon.js |
| js/05a_blocks.js | блоки (носить/ставить/ломать) |
| js/05b_items.js | предметы |
| js/05c_gun.js | GUN — пушка и ядра |
| js/05d_catapult.js | CATAPULT — катапульта и валуны |
| js/05g_ballista.js | BALLISTA — баллиста и стрелы |
| js/05h_ram.js | RAM — осадный таран |
| js/05i_rope.js | ROPE — физическая верёвка с 2 концами |
| js/05j_tractor.js | TRACTOR — тяжёлый гусеничный тягач |
| js/05k_barrel.js | BARRELS — взрывные бочки с фитилём (F) |
| js/06a_controls_combat.js | клавиши, камера, взаимодействие, triggerAttack |
| js/06b_touch.js | тач-управление, джойстик, кнопки |
| js/06c_main_loop.js | loop() — главный цикл |
| js/05e_npc.js | NPC |
| js/05f_ragdoll.js | RAGDOLL — падение игрока от сильных ударов; урон по источникам (CFG_R вверху файла) |
| js/06d_chat.js | CHAT — чат и команды |
| js/06e_multiplayer.js | NET — лобби, комнаты, список игроков (renderPlayers), PeerJS / WS |
| js/06f_mobile.js | кнопки 🔥🪢📦, зум щипком, поворот экрана (только тач) |
| server.cjs | необязательный LAN-сервер: `node server.cjs` |

Лобби (v002): кнопка #startMain запускает игру (в паузе подпись «Продолжить»);
кнопка паузы Esc — #pauseMenu (продолжить / настройки / выйти в лобби); секции #lbHome (создать / войти) и #lbRoom (код, игроки, выход) переключаются в NET.updateBadge().

Правила для агента: возвращай только изменённые функции/блоки с указанием файла и имени функции
(или diff/«найди → замени»), а не весь файл.
