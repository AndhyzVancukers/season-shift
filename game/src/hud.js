// The HUD and the screens around the game: the season card, score, health, air and hotbar, plus the
// title and end screens. This file only reads the run and writes DOM nodes; the game keeps the rules.

import { BLOCKS, HOTBAR, PLAYER, SEASON_SECONDS, SEASONS } from './config.js';

const BADGES = { spring: 'Sp', summer: 'Su', autumn: 'Au', winter: 'Wi' };

export function formatClock(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function swatchColor(id, season) {
  const top = BLOCKS[id].top;
  return typeof top === 'string' ? top : top[season];
}

export function createHud() {
  const el = (id) => document.getElementById(id);
  const nodes = {
    hud: el('hud'),
    seasonBadge: el('season-initial'),
    seasonName: el('season-name'),
    seasonNote: el('season-note'),
    seasonFill: el('season-fill'),
    seasonClock: el('season-clock'),
    score: el('score'),
    cycle: el('cycle'),
    healthFill: el('health-fill'),
    breathRow: el('breath-row'),
    breathFill: el('breath-fill'),
    message: el('message'),
    hotbar: el('hotbar'),
    title: el('title-screen'),
    dead: el('dead-screen'),
    deadTitle: el('dead-title'),
    deadStats: el('dead-stats'),
    best: el('best-score'),
    pause: el('pause-hint'),
  };

  let builtFor = null;
  let lastMessage = '';

  function buildHotbar(season) {
    nodes.hotbar.innerHTML = '';
    HOTBAR.forEach((id, index) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.index = String(index);
      slot.innerHTML = `
        <span class="slot-key">${index + 1}</span>
        <div class="swatch" style="background:${swatchColor(id, season)}"></div>
        <div class="slot-name">${BLOCKS[id].name}</div>
        <div class="slot-count">0</div>`;
      nodes.hotbar.appendChild(slot);
    });
    builtFor = season;
  }

  function update(game) {
    const { run } = game;
    const season = SEASONS[run.seasonIndex];
    if (builtFor !== season.id) buildHotbar(season.id);

    document.documentElement.style.setProperty('--accent', season.accent);
    document.documentElement.style.setProperty('--accent-ink', season.ink);

    nodes.seasonBadge.textContent = BADGES[season.id];
    nodes.seasonName.textContent = season.name;
    nodes.seasonNote.textContent = season.note;
    nodes.seasonClock.textContent = formatClock(run.clock);
    nodes.seasonFill.style.width = `${Math.max(0, Math.min(1, run.clock / SEASON_SECONDS)) * 100}%`;

    nodes.score.textContent = String(run.score);
    nodes.cycle.textContent = `Cycle ${run.cycle}`;
    const health = Math.max(0, Math.min(1, run.health / run.maxHealth));
    nodes.healthFill.style.width = `${health * 100}%`;
    nodes.healthFill.classList.toggle('low', health < 0.35);

    const air = run.breath < PLAYER.breath - 0.02;
    nodes.breathRow.hidden = !air;
    if (air) nodes.breathFill.style.width = `${Math.max(0, Math.min(1, run.breath / PLAYER.breath)) * 100}%`;

    if (run.message !== lastMessage) {
      nodes.message.textContent = run.message;
      nodes.message.classList.toggle('show', Boolean(run.message));
      lastMessage = run.message;
    }

    Array.from(nodes.hotbar.children).forEach((slot, index) => {
      const id = HOTBAR[index];
      slot.classList.toggle('selected', index === run.selected);
      slot.querySelector('.slot-count').textContent = String(run.inventory[id] ?? 0);
    });
  }

  function showTitle(best) {
    nodes.title.hidden = false;
    nodes.dead.hidden = true;
    nodes.hud.hidden = true;
    nodes.pause.hidden = true;
    nodes.best.textContent = String(best);
  }

  function showPlay() {
    nodes.title.hidden = true;
    nodes.dead.hidden = true;
    nodes.hud.hidden = false;
    nodes.pause.hidden = true;
  }

  function showDead(game, best) {
    const { run } = game;
    const cause = run.cause === 'drowned' ? 'The flood took you' : run.cause === 'fell' ? 'The island dropped you' : 'The season took you';
    nodes.deadTitle.textContent = cause;
    nodes.deadStats.textContent = `Score ${run.score} · Cycle ${run.cycle} · ${run.mined} blocks mined · ${run.placed} placed${best > run.score ? ` · best ${best}` : ''}`;
    nodes.dead.hidden = false;
    nodes.title.hidden = true;
    nodes.hud.hidden = true;
    nodes.pause.hidden = true;
  }

  function hideDead() {
    nodes.dead.hidden = true;
    nodes.hud.hidden = false;
  }

  function setPaused(paused) {
    nodes.pause.hidden = !paused;
  }

  return { update, showTitle, showPlay, showDead, hideDead, setPaused, nodes };
}
