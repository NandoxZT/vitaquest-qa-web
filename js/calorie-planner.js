(function (global) {
  "use strict";

  const ACTIVITY_FACTORS = {
    low: 1.2,
    light: 1.375,
    moderate: 1.55,
    high: 1.725
  };

  function estimate(profile) {
    const age = Number(profile.age);
    const weightKg = Number(profile.weightKg);
    const heightCm = Number(profile.heightCm);
    const activity = ACTIVITY_FACTORS[profile.activity];
    const goal = profile.goal;
    const bodyFatRaw = profile.bodyFatPercent;
    const hasBodyFat = bodyFatRaw !== undefined && bodyFatRaw !== null && bodyFatRaw !== "";
    const bodyFatPercent = hasBodyFat ? Number(bodyFatRaw) : null;
    const strengthTraining = profile.strengthTraining === true;

    if (!Number.isInteger(age) || age < 19 || age > 78) {
      return { ok: false, error: "Esta estimación está pensada para adultos de 19 a 78 años. Para menores o mayores, consulta a un profesional." };
    }
    if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300 || !Number.isFinite(heightCm) || heightCm < 120 || heightCm > 230) {
      return { ok: false, error: "Revisa peso y estatura. Si los valores quedan fuera de los rangos admitidos, pide una evaluación individual." };
    }
    if (!Number.isFinite(activity) || !["deficit", "recomposition"].includes(goal)) {
      return { ok: false, error: "Completa todos los campos para calcular una estimación." };
    }

    if (hasBodyFat && (!Number.isFinite(bodyFatPercent) || bodyFatPercent < 3 || bodyFatPercent > 60)) {
      return { ok: false, error: "El porcentaje de grasa es opcional; si lo añades, usa un valor entre 3 y 60 %." };
    }

    const bmi = weightKg / ((heightCm / 100) ** 2);
    const bmiCategory = bmi < 18.5 ? "bajo" : bmi < 25 ? "rango de referencia" : bmi < 30 ? "elevado" : "alto";
    if (bmi < 18.5) {
      return { ok: false, error: "Con este peso y estatura no generamos un objetivo automático de déficit o recomposición. Consulta a un profesional de salud." };
    }

    const formulaSexes = profile.sexCoefficient === "female"
      ? [{ key: "female", label: "", constant: -161 }]
      : profile.sexCoefficient === "male"
        ? [{ key: "male", label: "", constant: 5 }]
        : [{ key: "female", label: "", constant: -161 }, { key: "male", label: "", constant: 5 }];

    const resting = formulaSexes.map((sex) =>
      10 * weightKg + 6.25 * heightCm - 5 * age + sex.constant
    );
    const maintenance = resting.map((energy) => Math.round(energy * activity));
    const target = maintenance.map((energy) => goal === "deficit"
      ? Math.round(energy * 0.9)
      : energy
    );

    if (target.some((energy) => energy < 1000)) {
      return { ok: false, error: "La estimación produciría menos de 1.000 kcal al día. VitaQuest no propone ese objetivo; NIDDK advierte que por debajo de ese nivel no se cubren las recomendaciones de nutrientes." };
    }

    const low = (values) => Math.min(...values);
    const high = (values) => Math.max(...values);
    const proteinLow = Math.round(weightKg * (strengthTraining ? 1.6 : 1.2));
    const proteinHigh = Math.round(weightKg * (strengthTraining ? 2.2 : 1.6));
    const fatMassKg = bodyFatPercent === null ? null : Math.round(weightKg * bodyFatPercent / 10) / 10;
    const leanMassKg = bodyFatPercent === null ? null : Math.round((weightKg - fatMassKg) * 10) / 10;

    return {
      ok: true,
      goal,
      bmi: Math.round(bmi * 10) / 10,
      bmiCategory,
      bodyFatPercent,
      fatMassKg,
      leanMassKg,
      strengthTraining,
      restingMin: Math.round(low(resting)),
      restingMax: Math.round(high(resting)),
      maintenanceMin: low(maintenance),
      maintenanceMax: high(maintenance),
      targetMin: low(target),
      targetMax: high(target),
      applyTarget: Math.round(((low(target) + high(target)) / 2) / 25) * 25,
      proteinLow,
      proteinHigh,
      hasRange: maintenance.length > 1
    };
  }

  function formatRange(min, max) {
    return min === max
      ? `${min.toLocaleString("es-EC")} kcal/día`
      : `${min.toLocaleString("es-EC")}–${max.toLocaleString("es-EC")} kcal/día`;
  }

  global.VitaCaloriePlanner = { estimate, formatRange };
})(window);
