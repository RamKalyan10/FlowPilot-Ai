import jsonLogic from 'json-logic-js';

/**
 * Safely resolves dot-separated paths like "nodes.github-1.output.issues.0.title"
 */
export function resolvePath(obj, pathStr) {
  if (!pathStr || typeof pathStr !== 'string') return undefined;
  const parts = pathStr.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Safely interpolates {{path.to.value}} placeholders in strings or nested objects.
 * Never uses eval or dynamic code execution.
 */
export function interpolateTemplates(value, context) {
  if (typeof value === 'string') {
    const exactMatch = value.match(/^\{\{([^}]+)\}\}$/);
    if (exactMatch) {
      const resolved = resolvePath(context, exactMatch[1].trim());
      return resolved !== undefined ? resolved : value;
    }
    return value.replace(/\{\{([^}]+)\}\}/g, (_m, expr) => {
      const resolved = resolvePath(context, expr.trim());
      if (resolved === undefined || resolved === null) return '';
      return typeof resolved === 'object' ? JSON.stringify(resolved) : String(resolved);
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateTemplates(item, context));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = interpolateTemplates(v, context);
    }
    return out;
  }
  return value;
}

export function evaluateCondition(condition, context) {
  if (!condition || typeof condition !== 'object') return false;
  return Boolean(jsonLogic.apply(condition, context));
}
