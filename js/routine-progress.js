(function (global) {
  "use strict";

  function localDayKey(value) {
    const d = new Date(value);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function mondayOf(value) {
    const d = new Date(value);
    d.setHours(0, 0, 0, 0);
    const offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    return d;
  }

  function weekKey(value) {
    return localDayKey(mondayOf(value));
  }

  function getProgress(sessions, now = new Date()) {
    const completed = Array.isArray(sessions) ? sessions : [];
    const currentWeek = weekKey(now);
    const weekDays = new Set(completed
      .filter((item) => item.completedAt && weekKey(item.completedAt) === currentWeek)
      .map((item) => localDayKey(item.completedAt)));

    const byWeek = new Map();
    completed.forEach((item) => {
      if (!item.completedAt) return;
      const key = weekKey(item.completedAt);
      if (!byWeek.has(key)) byWeek.set(key, new Set());
      byWeek.get(key).add(localDayKey(item.completedAt));
    });
    let weeklyStreak = 0;
    let cursor = mondayOf(now);
    // Keep the previous completed streak visible while the current week is in progress.
    if ((byWeek.get(localDayKey(cursor)) || new Set()).size < 2) {
      cursor.setDate(cursor.getDate() - 7);
    }
    while (true) {
      const key = localDayKey(cursor);
      const days = byWeek.get(key);
      if (!days || days.size < 2) break;
      weeklyStreak += 1;
      cursor.setDate(cursor.getDate() - 7);
    }

    const count = completed.length;
    const rankScore = count + weeklyStreak * 2;
    const tiers = [{ name: "Bronce", at: 0 }, { name: "Plata", at: 8 }, { name: "Oro", at: 20 }, { name: "Platino", at: 40 }, { name: "Diamante", at: 75 }, { name: "Máster", at: 120 }];
    let current = tiers[0], next = null;
    for (let i = 0; i < tiers.length; i += 1) {
      if (rankScore >= tiers[i].at) { current = tiers[i]; next = tiers[i + 1] || null; }
    }
    return { daysThisWeek: weekDays.size, weeklyStreak, totalSessions: count, rank: current.name, rankScore, nextRankAt: next ? next.at : null, nextRankName: next ? next.name : null };
  }

  global.VitaRoutineProgress = { getProgress };
})(window);

