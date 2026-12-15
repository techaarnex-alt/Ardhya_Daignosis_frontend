import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuEye, LuEyeOff, LuLockKeyhole } from 'react-icons/lu';
import { getHiddenParameterIds, setParameterVisibility } from '../../utils/reportVisibility';

const parameterId = (parameter, index) => String(
  parameter?.id || parameter?._id || parameter?.parameterDefId || parameter?.testId || `parameter-${index}`
);

const formulaDetails = (parameter) => {
  const resultConfig = parameter?.resultConfig || {};
  const formula = parameter?.formulaSnapshot || parameter?.formula || resultConfig.formula || parameter?.calculation;
  const definition = formula?.definition || parameter?.formulaDefinition || formula?.version?.definition;
  const bindings = formula?.bindings || parameter?.formulaBindings || resultConfig.formula?.bindings || [];
  const calculated = resultConfig.control === 'calculated' || Boolean(formula || definition);
  const dependencies = definition?.dependencies || formula?.dependencies || [];
  const dependencyIds = bindings
    .map((binding) => binding?.parameterId || binding?.parameterDefId)
    .filter(Boolean)
    .map(String);
  const needsLocalDependencies = dependencies.some((dependency) =>
    dependency?.source !== 'constant' && dependency?.sourceType !== 'constant'
  );
  const hasUnresolvedDependency = dependencies.some((dependency) => {
    if (dependency?.source === 'constant' || dependency?.sourceType === 'constant') return false;
    const binding = bindings.find((item) => item?.variable === dependency?.variable);
    return !binding || (!binding.parameterId && !binding.parameterDefId && binding.sourceType !== 'cross-service');
  });

  return {
    calculated,
    dependencyIds,
    // A formula without its local bindings cannot be safely narrowed in the browser.
    dependenciesUnavailable: calculated && (!definition || (needsLocalDependencies && (dependencyIds.length === 0 || hasUnresolvedDependency))),
  };
};

export const isMultiParameterTest = (test) =>
  test?.testType === 'multi_parameter' || test?.testType === 'panel' || (test?.parameters || []).length > 1;

export const defaultSelectedParameterIds = (test) =>
  (test?.parameters || []).map(parameterId);

export function resolvePanelParameterSelection(test, requestedIds) {
  const parameters = test?.parameters || [];
  const byId = new Map(parameters.map((parameter, index) => [parameterId(parameter, index), parameter]));
  const selected = new Set((requestedIds || []).filter((id) => byId.has(String(id))).map(String));
  const locked = new Set();

  parameters.forEach((parameter, index) => {
    const id = parameterId(parameter, index);
    if (test.isCbc ? Boolean(parameter.bookingLock) :
        parameter?.optional !== true || parameter?.required === true || parameter?.resultConfig?.required === true) {
      selected.add(id);
      locked.add(id);
    }
  });

  let dependenciesUnavailable = false;
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of selected) {
      const details = formulaDetails(byId.get(id));
      if (!details.calculated) continue;
      if (details.dependenciesUnavailable) dependenciesUnavailable = true;
      for (const dependencyId of details.dependencyIds) {
        if (!byId.has(dependencyId)) continue;
        if (!selected.has(dependencyId)) {
          selected.add(dependencyId);
          changed = true;
        }
        locked.add(dependencyId);
      }
    }
  }

  if (dependenciesUnavailable) {
    // Keep the complete panel selected when formula metadata does not identify
    // the local dependency parameters. This avoids an unsafe deselection.
    parameters.forEach((parameter, index) => {
      const id = parameterId(parameter, index);
      selected.add(id);
      locked.add(id);
    });
  }

  return { selectedIds: [...selected], lockedIds: locked, dependenciesUnavailable };
}

const isWidalPanel = (test) => /\bwidal\b/i.test(String(test?.name || test?.bookingLabel || ''));

export default function PanelParameterSelector({ test, selectedIds, onChange, visibilityScope }) {
  const parameters = test?.parameters || [];
  const panelId = String(test?.id || test?._id || test?.backendId || '');
  const [hiddenParameterIds, setHiddenParameterIds] = useState(
    () => getHiddenParameterIds(visibilityScope, panelId)
  );
  const selection = useMemo(
    () => resolvePanelParameterSelection(test, selectedIds),
    [test, selectedIds]
  );
  const selectAllRef = useRef(null);
  const allSelected = parameters.length > 0 && selection.selectedIds.length === parameters.length;
  const selectableIds = parameters
    .map(parameterId)
    .filter((id) => !selection.lockedIds.has(id));
  const someSelectableSelected = selectableIds.some((id) => selection.selectedIds.includes(id));

  useEffect(() => {
    const current = new Set((selectedIds || []).map(String));
    const next = new Set(selection.selectedIds);
    if (current.size !== next.size || [...next].some((id) => !current.has(id))) onChange(selection.selectedIds);
  }, [onChange, selectedIds, selection.selectedIds]);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = !allSelected && someSelectableSelected;
  }, [allSelected, someSelectableSelected]);

  useEffect(() => {
    setHiddenParameterIds(getHiddenParameterIds(visibilityScope, panelId));
  }, [visibilityScope?.userId, visibilityScope?.laboratoryId, visibilityScope?.recordId, panelId]);

  const toggleParameter = (id) => {
    if (selection.lockedIds.has(id)) return;
    const next = new Set(selection.selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  const toggleAll = () => {
    const next = new Set(selection.selectedIds);
    if (allSelected) selectableIds.forEach((id) => next.delete(id));
    else parameters.forEach((parameter, index) => next.add(parameterId(parameter, index)));
    onChange([...next]);
  };

  const toggleReportVisibility = (id) => {
    const visible = hiddenParameterIds.has(id);
    setParameterVisibility(visibilityScope, panelId, id, visible);
    setHiddenParameterIds((current) => {
      const next = new Set(current);
      if (visible) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section className="panel-parameter-selector" aria-label={`${test.name} parameter selection`} onClick={(event) => event.stopPropagation()}>
      <label className="panel-parameter-select-all">
        <input
          ref={selectAllRef}
          type="checkbox"
          checked={allSelected}
          onChange={toggleAll}
          disabled={!selectableIds.length}
        />
        <span>Select all parameters</span>
      </label>
      {test.isCbc && (
        <input type="hidden" name="cbcParameterIds" value={JSON.stringify(selection.selectedIds)} />
      )}
      <div className="panel-parameter-list">
        {parameters.map((parameter, index) => {
          const id = parameterId(parameter, index);
          const locked = selection.lockedIds.has(id);
          const hidden = hiddenParameterIds.has(id);
          return (
            <div key={id} className={`panel-parameter-option ${locked ? 'is-required' : ''}`}>
              <label className="panel-parameter-selection">
                <input
                  type="checkbox"
                  checked={selection.selectedIds.includes(id)}
                  disabled={locked}
                  onChange={() => toggleParameter(id)}
                />
                <span>{parameter.name || parameter.label || `Parameter ${index + 1}`}</span>
                {locked && <small className="panel-parameter-required"><LuLockKeyhole /> {parameter.bookingLock || 'Required'}</small>}
              </label>
              {!isWidalPanel(test) && (
                <button
                  type="button"
                  className={`panel-parameter-visibility ${hidden ? 'is-hidden' : ''}`}
                  onClick={() => toggleReportVisibility(id)}
                  title={hidden ? 'Show this parameter in this browser\'s report output' : 'Hide this parameter from this browser\'s report output'}
                  aria-label={hidden ? `Show ${parameter.name || parameter.label || `parameter ${index + 1}`} in report` : `Hide ${parameter.name || parameter.label || `parameter ${index + 1}`} from report`}
                >
                  {hidden ? <LuEyeOff /> : <LuEye />}
                  <span>{hidden ? 'Show' : 'Hide'}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      {selection.dependenciesUnavailable && (
        <small className="panel-parameter-safety-note">Formula dependency details are unavailable; all parameters remain selected.</small>
      )}
      {!isWidalPanel(test) && <small className="panel-parameter-visibility-note">Report visibility is saved only in this browser.</small>}
    </section>
  );
}
