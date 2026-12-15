import React, { useState, useEffect, useMemo, useRef } from 'react';
import TestCategoryIcon from '../common/TestCategoryIcon';
import PanelParameterSelector, { defaultSelectedParameterIds, isMultiParameterTest } from './PanelParameterSelector';
import { useApp } from '../../context/AppContext';
import { getBookingVisibilityScopeId } from '../../utils/reportVisibility';
import './CategoryInvestigationPicker.css';

export default function CategoryInvestigationPicker({
  catalogue = [],
  testGroups = [],
  tests = [],
  loadingGroups = false,
  onSelectionChange,
}) {
  const { currentUser, labProfile } = useApp();
  const testGroupsList = useMemo(() => testGroups.map((group) => group.rawGroup || group), [testGroups]);
  const testsLookupMap = useMemo(() => {
    const byName = new Map();
    for (const test of tests) {
      const name = (test.name || test.investigation || '').trim().toLowerCase();
      if (name) byName.set(name, test);
    }
    return byName;
  }, [tests]);
  const [activeCategory, setActiveCategory] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTests, setSelectedTests] = useState([]);
  const [parameterSelections, setParameterSelections] = useState({});
  const [activeIndex, setActiveIndex] = useState(-1);
  const bookingVisibilityScopeId = useRef(getBookingVisibilityScopeId()).current;

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const dropdownItemsRef = useRef(null);
  const visibilityScope = useMemo(() => ({
    userId: currentUser?._id || currentUser?.id || '',
    laboratoryId: labProfile?.id || currentUser?.laboratory?._id || currentUser?.laboratory?.id || '',
    recordId: bookingVisibilityScopeId,
  }), [bookingVisibilityScopeId, currentUser, labProfile?.id]);

  // Ensure 'All' category is selected once groups are loaded
  useEffect(() => {
    if (!activeCategory && testGroupsList.length > 0) {
      setActiveCategory('All');
    }
  }, [testGroupsList, activeCategory]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Helper to extract all tests from a specific test group
  const extractGroupTests = (group) => {
    if (!group) return [];
    const tests = [];
    const seen = new Set();
    const groupName = group.name || '';
    const groupId = group.backendId || group._id;

    // 1. From group.tests (nested tests array from /api/v1/test-groups)
    if (Array.isArray(group.tests)) {
      group.tests.forEach((t) => {
        if (!t) return;
        if (typeof t === 'object' && (t.status === 'inactive' || t.orderable === false)) {
          return;
        }
        const name = typeof t === 'string' ? t.trim() : (t.name || t.investigation || '').trim();
        // Skip invalid/unnamed tests
        if (!name) return;

        const lower = name.toLowerCase();
        if (seen.has(lower)) return;
        seen.add(lower);

        let rate = 0;
        if (typeof t === 'object') {
          // Priority A: Check root rate
          if (t.rate !== undefined && t.rate !== null && Number(t.rate) > 0) {
            rate = Number(t.rate);
          }

          // Priority B: Check parameters array
          if (!rate && Array.isArray(t.parameters) && t.parameters.length > 0) {
            const paramWithRate = t.parameters.find(
              (p) => p && p.rate !== undefined && p.rate !== null && Number(p.rate) > 0
            );
            if (paramWithRate) {
              rate = Number(paramWithRate.rate);
            } else if (t.parameters[0]?.rate !== undefined && Number(t.parameters[0].rate) > 0) {
              rate = Number(t.parameters[0].rate);
            }
          }

          // Priority C: Check pricing object
          if (!rate && t.pricing) {
            if (t.pricing.mrp && Number(t.pricing.mrp) > 0) {
              rate = Number(t.pricing.mrp);
            } else if (t.pricing.net && Number(t.pricing.net) > 0) {
              rate = Number(t.pricing.net);
            }
          }

          // Priority D: Check tests collection lookup from /api/v1/tests
          if (!rate && testsLookupMap.has(lower)) {
            const matched = testsLookupMap.get(lower);
            if (matched.rate !== undefined && Number(matched.rate) > 0) {
              rate = Number(matched.rate);
            } else if (matched.pricing?.mrp && Number(matched.pricing.mrp) > 0) {
              rate = Number(matched.pricing.mrp);
            }
          }

          // Priority E: Check catalogue prop if present
          if (!rate && Array.isArray(catalogue)) {
            const fromCat = catalogue.find(
              (c) => (c.name || c.investigation || '').trim().toLowerCase() === lower
            );
            if (fromCat && fromCat.rate && Number(fromCat.rate) > 0) {
              rate = Number(fromCat.rate);
            }
          }
        } else {
          // When t is string, lookup from map or catalogue
          if (testsLookupMap.has(lower)) {
            const matched = testsLookupMap.get(lower);
            if (matched?.rate && Number(matched.rate) > 0) rate = Number(matched.rate);
            else if (matched?.pricing?.mrp && Number(matched.pricing.mrp) > 0) {
              rate = Number(matched.pricing.mrp);
            }
          }
          if (!rate && Array.isArray(catalogue)) {
            const fromCat = catalogue.find(
              (c) => (c.name || c.investigation || '').trim().toLowerCase() === lower
            );
            if (fromCat && fromCat.rate && Number(fromCat.rate) > 0) {
              rate = Number(fromCat.rate);
            }
          }
        }

        const catalogueTest = testsLookupMap.get(lower);
        tests.push({
          id: typeof t === 'object' ? String(t.id || t._id || lower) : lower,
          name: name,
          bookingLabel: t.bookingLabel,
          isCbc: t.isCbc,
          category: groupName,
          categoryId: groupId,
          rate,
          unit:
            (typeof t === 'object' && t.unit) ||
            (t.parameters && t.parameters[0]?.unit) ||
            '',
          range:
            (typeof t === 'object' && (t.range || t.referenceRange)) ||
            (t.parameters && t.parameters[0]?.referenceRange) ||
            '',
          testType: typeof t === 'object' ? (t.testType || catalogueTest?.testType) : catalogueTest?.testType,
          parameters: typeof t === 'object' && Array.isArray(t.parameters) && t.parameters.length
            ? t.parameters
            : (catalogueTest?.parameters || []),
        });
      });
    }

    // 2. From group.panels if present
    if (Array.isArray(group.panels)) {
      group.panels.forEach((p) => {
        if (!p || !p.name) return;
        if (!p.parameters?.length && tests.some((test) => test.bookingLabel === p.name.trim())) return;
        const lower = p.name.trim().toLowerCase();
        if (seen.has(lower)) return;
        seen.add(lower);
        let rate = p.rate !== undefined && p.rate !== null ? Number(p.rate) : 0;
        if (!rate && testsLookupMap.has(lower)) {
          const match = testsLookupMap.get(lower);
          if (match?.rate) rate = Number(match.rate);
        }
        tests.push({
          id: p.id || p._id || lower,
          name: p.name.trim(),
          category: groupName,
          categoryId: groupId,
          rate,
          testType: p.testType || testsLookupMap.get(lower)?.testType,
          parameters: Array.isArray(p.parameters) && p.parameters.length ? p.parameters : (testsLookupMap.get(lower)?.parameters || []),
        });
      });
    }

    // 3. Fallback from group.testNames if tests array was not populated
    if (!tests.length && Array.isArray(group.testNames)) {
      group.testNames.forEach((rawName) => {
        if (!rawName || typeof rawName !== 'string' || !rawName.trim()) return;
        const lower = rawName.trim().toLowerCase();
        if (seen.has(lower)) return;
        seen.add(lower);
        let rate = 0;
        if (testsLookupMap.has(lower)) {
          const match = testsLookupMap.get(lower);
          if (match?.rate) rate = Number(match.rate);
        }
        tests.push({
          id: lower,
          name: rawName.trim(),
          category: groupName,
          categoryId: groupId,
          rate,
          testType: testsLookupMap.get(lower)?.testType,
          parameters: testsLookupMap.get(lower)?.parameters || [],
        });
      });
    }

    return tests;
  };

  // Total count of all tests and nested parameters across all categories (matching Test Catalogue)
  const { totalAllTestsCount, totalAllParamsCount } = useMemo(() => {
    let tCount = 0;
    let pCount = 0;
    testGroupsList.forEach((g) => {
      if (Array.isArray(g.tests)) {
        g.tests.forEach((t) => {
          if (!t) return;
          const name = typeof t === 'string' ? t.trim() : (t.name || t.investigation || '').trim();
          if (name) {
            tCount++;
            if (Array.isArray(t.parameters) && t.parameters.length > 0) {
              pCount += t.parameters.length;
            } else {
              pCount += 1;
            }
          }
        });
      } else if (Array.isArray(g.testNames)) {
        tCount += g.testNames.filter(Boolean).length;
        pCount += g.testNames.filter(Boolean).length;
      }
    });
    return { totalAllTestsCount: tCount, totalAllParamsCount: pCount };
  }, [testGroupsList]);

  // Find active group object from API data (null when 'All' is selected)
  const activeGroup = useMemo(() => {
    if (!activeCategory || activeCategory === 'All') return null;
    return testGroupsList.find(
      (g) => (g.name || '').toLowerCase() === activeCategory.toLowerCase()
    );
  }, [testGroupsList, activeCategory]);

  // Extract all tests for the active category directly, or ALL categories when activeCategory === 'All'
  const activeGroupTests = useMemo(() => {
    if (activeCategory === 'All') {
      const allTests = [];
      const seen = new Set();
      testGroupsList.forEach((group) => {
        const tests = extractGroupTests(group);
        tests.forEach((t) => {
          const key = `${t.category}-${t.name}`.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            allTests.push(t);
          }
        });
      });
      allTests.sort((a, b) => a.name.localeCompare(b.name));
      return allTests;
    }

    if (!activeGroup) return [];
    const tests = extractGroupTests(activeGroup);
    tests.sort((a, b) => a.name.localeCompare(b.name));
    return tests;
  }, [activeCategory, activeGroup, testGroupsList, catalogue, testsLookupMap]);

  // Filter tests inside active category (or all categories) by search input
  const filteredTests = useMemo(() => {
    if (!searchQuery.trim()) return activeGroupTests;
    const q = searchQuery.toLowerCase().trim();
    return activeGroupTests.filter((t) =>
      t.name.toLowerCase().includes(q) ||
      t.bookingLabel?.toLowerCase().includes(q) ||
      (q === 'kft' && /\bkidney\s+function\s+test\b/i.test(t.name)) ||
      (t.category && t.category.toLowerCase().includes(q))
    );
  }, [activeGroupTests, searchQuery]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery, activeCategory]);

  useEffect(() => {
    const container = dropdownItemsRef.current;
    const item = container?.querySelector('[data-keyboard-active="true"]');
    if (!container || !item) return;
    if (item.offsetTop < container.scrollTop) container.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > container.scrollTop + container.clientHeight) {
      container.scrollTop = item.offsetTop + item.offsetHeight - container.clientHeight;
    }
  }, [activeIndex, isFocused]);

  // Click on category button: selects the group, does NOT open dropdown yet
  const handleCategoryClick = (groupName) => {
    setActiveCategory(groupName);
    setSearchQuery('');
  };

  // Toggle selection of a test
  const handleToggleTest = (test) => {
    const isAlreadySelected = selectedTests.some(
      (t) => t.name.toLowerCase() === test.name.toLowerCase()
    );

    let next;
    if (isAlreadySelected) {
      next = selectedTests.filter(
        (t) => t.name.toLowerCase() !== test.name.toLowerCase()
      );
    } else {
      next = [...selectedTests, test];
    }

    setSelectedTests(next);
    if (!isAlreadySelected && isMultiParameterTest(test)) {
      setParameterSelections((current) => ({
        ...current,
        [test.id]: defaultSelectedParameterIds(test),
      }));
    } else if (isAlreadySelected) {
      setParameterSelections((current) => {
        const nextSelections = { ...current };
        delete nextSelections[test.id];
        return nextSelections;
      });
    }
    setSearchQuery('');
    if (inputRef.current) {
      inputRef.current.focus();
    }

    if (onSelectionChange) {
      const total = next.reduce((sum, t) => sum + Number(t.rate || 0), 0);
      onSelectionChange(total);
    }
  };

  const handleRemoveTest = (testName) => {
    const next = selectedTests.filter(
      (t) => t.name.toLowerCase() !== testName.toLowerCase()
    );
    setSelectedTests(next);
    const removed = selectedTests.find((test) => test.name.toLowerCase() === testName.toLowerCase());
    if (removed) {
      setParameterSelections((current) => {
        const nextSelections = { ...current };
        delete nextSelections[removed.id];
        return nextSelections;
      });
    }

    if (onSelectionChange) {
      const total = next.reduce((sum, t) => sum + Number(t.rate || 0), 0);
      onSelectionChange(total);
    }
  };

  // Count how many tests of the active category are currently selected
  const activeCategorySelectedCount = useMemo(() => {
    if (!activeGroupTests.length) return 0;
    const activeNames = new Set(activeGroupTests.map((t) => t.name.toLowerCase()));
    return selectedTests.filter((t) => activeNames.has(t.name.toLowerCase())).length;
  }, [activeGroupTests, selectedTests]);

  // Check if all tests of the active category are selected
  const isAllCategorySelected = useMemo(() => {
    if (!activeGroupTests.length) return false;
    return activeGroupTests.every((test) =>
      selectedTests.some(
        (t) => t.name.toLowerCase() === test.name.toLowerCase()
      )
    );
  }, [activeGroupTests, selectedTests]);

  // Toggle add all / remove all tests for the active category
  const handleToggleAllCategory = () => {
    let next;
    if (isAllCategorySelected) {
      // Remove all tests belonging to this active category
      const activeTestNames = new Set(
        activeGroupTests.map((t) => t.name.toLowerCase())
      );
      next = selectedTests.filter(
        (t) => !activeTestNames.has(t.name.toLowerCase())
      );
    } else {
      // Add all tests from active category that aren't already selected
      const existingNames = new Set(
        selectedTests.map((t) => t.name.toLowerCase())
      );
      const toAdd = activeGroupTests.filter(
        (t) => !existingNames.has(t.name.toLowerCase())
      );
      next = [...selectedTests, ...toAdd];
    }

    setSelectedTests(next);
    if (onSelectionChange) {
      const total = next.reduce((sum, t) => sum + Number(t.rate || 0), 0);
      onSelectionChange(total);
    }
  };

  return (
    <div
      className={`category-investigation-picker-container ${
        isFocused ? 'is-dropdown-open' : ''
      }`}
    >
      {/* 1. Category Buttons Fetched 100% Dynamically from /api/v1/test-groups with 'All' Option */}
      <div className="category-pills-grid" role="tablist">
        {/* 'All' Button containing all individual tests across all categories */}
        <button
          type="button"
          className={`category-pill-btn ${activeCategory === 'All' ? 'is-active' : ''}`}
          onClick={() => handleCategoryClick('All')}
          title={`All Categories: ${totalAllTestsCount} individual tests`}
        >
          <TestCategoryIcon category="All" className="category-pill-icon" />
          <span className="category-pill-name">All</span>
          {totalAllTestsCount > 0 && (
            <span className="category-pill-count">{totalAllTestsCount}</span>
          )}
          {totalAllParamsCount > 0 && (
            <span className="category-pill-subcount" title={`${totalAllParamsCount} nested parameters`}>
              {totalAllParamsCount}p
            </span>
          )}
        </button>

        {loadingGroups && testGroupsList.length === 0 ? (
          <span className="categories-loading-hint">Loading test groups from API...</span>
        ) : (
          testGroupsList.map((group) => {
            const groupName = group.name;
            const validTests = Array.isArray(group.tests)
              ? group.tests.filter(
                  (t) =>
                    t &&
                    (typeof t === 'string'
                      ? t.trim()
                      : t.name && typeof t.name === 'string' && t.name.trim())
                )
              : Array.isArray(group.testNames)
              ? group.testNames.filter(Boolean)
              : [];
            const count = validTests.length;
            const isActive =
              (activeCategory || '').toLowerCase() === groupName.toLowerCase();

            return (
              <button
                key={group._id || group.id || groupName}
                type="button"
                className={`category-pill-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => handleCategoryClick(groupName)}
                title={`${groupName} (${count} tests)`}
              >
                <TestCategoryIcon category={groupName} className="category-pill-icon" />
                <span className="category-pill-name">{groupName}</span>
                {count > 0 && <span className="category-pill-count">{count}</span>}
              </button>
            );
          })
        )}
      </div>

      {/* 2. Lab Investigations Input Box & Focus-triggered Dropdown */}
      <div
        className={`lab-investigations-field-wrapper ${isFocused ? 'is-open' : ''}`}
        ref={containerRef}
      >
        <div className="lab-investigations-header-row">
          <label className="lab-investigations-label">
            Lab Investigations
            {activeCategory === 'All' && (
              <span className="all-tests-hint" style={{ fontSize: '12px', color: '#648b84', fontWeight: 500, marginLeft: '6px' }}>
                (All {activeGroupTests.length} tests)
              </span>
            )}
          </label>
          {activeCategory !== 'All' && activeCategory && activeGroupTests.length > 0 && (
            <button
              type="button"
              className={`category-add-all-quick-btn ${isAllCategorySelected ? 'is-selected' : ''}`}
              onClick={handleToggleAllCategory}
              title={
                isAllCategorySelected
                  ? `Remove all tests from ${activeCategory}`
                  : `Add all ${activeGroupTests.length} tests from ${activeCategory}`
              }
            >
              {isAllCategorySelected ? (
                <>
                  <span className="add-all-icon">✓</span>
                  <span>
                    All {activeCategory} added ({activeCategorySelectedCount}/{activeGroupTests.length}) · <span className="remove-link">Remove all</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="add-all-icon">+</span>
                  <span>
                    Add all {activeCategory} tests ({activeGroupTests.length})
                  </span>
                </>
              )}
            </button>
          )}
        </div>

        <div
          className={`lab-investigations-input-box ${isFocused ? 'is-focused' : ''}`}
          onClick={() => {
            setIsFocused(true);
            inputRef.current?.focus();
            setTimeout(() => {
              containerRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
              });
            }, 80);
          }}
        >
          {/* Selected Test Chips inside the box */}
          {selectedTests.map((test) => (
            <React.Fragment key={test.name}>
              <span className="selected-test-chip">
                <span className="chip-name">{test.bookingLabel || test.name}</span>
                <span className="chip-rate">(Rs.{test.rate})</span>
                <button
                  type="button"
                  className="chip-remove-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveTest(test.name);
                  }}
                  title={`Remove ${test.name}`}
                >
                  ✕
                </button>
              </span>
              {isMultiParameterTest(test) && (
                <PanelParameterSelector
                  test={test}
                  selectedIds={parameterSelections[test.id] || defaultSelectedParameterIds(test)}
                  onChange={(selectedIds) => setParameterSelections((current) => ({ ...current, [test.id]: selectedIds }))}
                  visibilityScope={visibilityScope}
                />
              )}
            </React.Fragment>
          ))}

          {/* Search / focus input */}
          <input
            ref={inputRef}
            type="text"
            className="lab-investigations-search-input"
            placeholder={
              selectedTests.length === 0
                ? activeCategory === 'All'
                  ? 'Search any individual test across all categories (e.g. Hemoglobin, TLC, Creatinine, Lipid, CBC)...'
                  : activeCategory
                  ? `Click here to choose ${activeCategory} tests...`
                  : 'Click here to choose investigations...'
                : activeCategory === 'All'
                ? 'Search and add another test...'
                : `Add another test from ${activeCategory}...`
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setIsFocused(true)}
            role="combobox"
            aria-expanded={Boolean(isFocused && activeCategory)}
            aria-controls="investigation-options"
            aria-activedescendant={isFocused && activeIndex >= 0 ? `investigation-option-${activeIndex}` : undefined}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setIsFocused(true);
                setActiveIndex((current) => filteredTests.length ?
                  (event.key === 'ArrowDown' ? Math.min(current + 1, filteredTests.length - 1) : current <= 0 ? 0 : current - 1) : -1);
              } else if (event.key === 'Enter' && isFocused && filteredTests[activeIndex]) {
                event.preventDefault();
                handleToggleTest(filteredTests[activeIndex]);
              } else if (event.key === 'Escape' && isFocused) {
                event.preventDefault();
                setIsFocused(false);
                setActiveIndex(-1);
              }
            }}
          />
        </div>

        {/* Dynamic Dropdown: Opens ONLY when user clicks inside the box */}
        {isFocused && activeCategory && (
          <div className="investigations-dropdown-menu">
            <div className="dropdown-category-header">
              <span>
                {activeCategory === 'All'
                  ? `All Individual Investigations (${activeGroupTests.length} tests)`
                  : `${activeCategory} Investigations (${activeGroupTests.length} tests)`}
              </span>
              <div className="dropdown-header-actions">
                {activeCategory !== 'All' && (
                  <button
                    type="button"
                    className={`dropdown-select-all-btn ${isAllCategorySelected ? 'is-selected' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault(); // prevent input blur before selection
                      handleToggleAllCategory();
                    }}
                    title={
                      isAllCategorySelected
                        ? `Remove all ${activeCategory} tests`
                        : `Add all ${activeCategory} tests (${activeGroupTests.length})`
                    }
                  >
                    {isAllCategorySelected
                      ? '✓ All added (Remove all)'
                      : `+ Add all ${activeCategory} tests (${activeGroupTests.length})`}
                  </button>
                )}
                <button
                  type="button"
                  className="dropdown-close-btn"
                  onClick={() => setIsFocused(false)}
                  title="Close dropdown"
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div className="dropdown-items-scroll" ref={dropdownItemsRef} id="investigation-options" role="listbox" aria-multiselectable="true">
              {filteredTests.length > 0 ? (
                filteredTests.map((test, index) => {
                  const isSelected = selectedTests.some(
                    (t) => t.name.toLowerCase() === test.name.toLowerCase()
                  );

                  return (
                    <div
                      key={`${test.category || ''}-${test.id || test.name}`}
                      id={`investigation-option-${index}`}
                      role="option"
                      aria-selected={isSelected}
                      data-keyboard-active={index === activeIndex}
                      className={`dropdown-test-item ${isSelected ? 'is-selected' : ''} ${index === activeIndex ? 'is-keyboard-active' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault(); // prevent input blur before selection
                        handleToggleTest(test);
                      }}
                    >
                      <div className="test-item-left">
                        <span className="test-item-title">
                          {test.bookingLabel || test.name} <span className="test-item-rate">(Rs.{test.rate})</span>
                        </span>
                        {test.category && (
                          <span className="test-item-category-tag">
                            {test.category}
                          </span>
                        )}
                      </div>
                      {isSelected && <span className="test-item-check">✓</span>}
                    </div>
                  );
                })
              ) : (
                <div className="dropdown-empty-item">
                  No tests found{activeCategory !== 'All' ? ` in ${activeCategory}` : ''} matching "{searchQuery}".
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Hidden inputs to submit selected bookable tests, IDs, and rates with the form */}
      {selectedTests.map((t) => (
        <React.Fragment key={t.id || t.name}>
          <input type="hidden" name="tests" value={t.name} />
          <input type="hidden" name="bookableTestIds" value={t.id} />
          <input type="hidden" name="testRates" value={t.rate || 0} />
          {t.categoryId && (
            <input type="hidden" name="categoryIds" value={t.categoryId} />
          )}
        </React.Fragment>
      ))}
      <input
        type="hidden"
        name="fee"
        value={selectedTests.reduce((sum, t) => sum + Number(t.rate || 0), 0)}
      />
      <input
        type="hidden"
        name="feeOverride"
        value={selectedTests.reduce((sum, t) => sum + Number(t.rate || 0), 0)}
      />
      <input type="hidden" name="parameterVisibilityBookingScope" value={bookingVisibilityScopeId} />
    </div>
  );
}
