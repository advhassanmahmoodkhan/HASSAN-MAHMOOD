import React, { useState } from 'react';
import {
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import { SimpleMarkdown } from './SimpleMarkdown';
import { validateMapsQueryRequest } from '../lib/legalValidation';
import type { MapsGroundingResponse } from '../types/legal';

interface CityPreset {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}

const PUNJAB_CITY_PRESETS: CityPreset[] = [
  { id: 'lahore', label: 'Lahore (LHC Principal Seat)', latitude: 31.5546, longitude: 74.3239 },
  { id: 'rawalpindi', label: 'Rawalpindi (LHC Bench / District Courts)', latitude: 33.5973, longitude: 73.0479 },
  { id: 'multan', label: 'Multan (LHC Bench / Judicial Complex)', latitude: 30.1984, longitude: 71.4687 },
  { id: 'faisalabad', label: 'Faisalabad (District & Sessions Courts)', latitude: 31.4187, longitude: 73.0791 },
  { id: 'gujranwala', label: 'Gujranwala (District & Sessions Courts)', latitude: 32.1617, longitude: 74.1883 },
  { id: 'bahawalpur', label: 'Bahawalpur (LHC Bench / District Courts)', latitude: 29.3956, longitude: 71.6836 },
  { id: 'sialkot', label: 'Sialkot (Judicial Complex)', latitude: 32.4945, longitude: 74.5229 },
  { id: 'sargodha', label: 'Sargodha (District Courts)', latitude: 32.0836, longitude: 72.6711 },
];

const QUICK_COURT_QUERIES = [
  'District and Sessions Courts and Judicial Complex',
  'Lahore High Court Bench and Bar Association',
  'Punjab Forensic Science Agency (PFSA) and Forensic Labs',
  'Police Stations and SSP Investigation Offices nearby',
];

export const MapsLocatorPanel: React.FC = () => {
  const [query, setQuery] = useState('District and Sessions Courts and Lahore High Court nearby');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('lahore');
  const [geoCoords, setGeoCoords] = useState<{
    latitude: number;
    longitude: number;
    label: string;
  } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<MapsGroundingResponse | null>(null);

  const selectedPreset =
    PUNJAB_CITY_PRESETS.find((p) => p.id === selectedPresetId) || PUNJAB_CITY_PRESETS[0];

  const activeLocation = geoCoords ?? {
    latitude: selectedPreset.latitude,
    longitude: selectedPreset.longitude,
    label: selectedPreset.label,
  };

  const handleUseMyLocation = () => {
    setGeoStatus(null);
    if (!navigator.geolocation) {
      setGeoStatus('Browser geolocation is unavailable. Using selected Punjab city coordinates.');
      return;
    }

    setGeoStatus('Requesting device coordinates...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoCoords({
          latitude: Number(position.coords.latitude.toFixed(5)),
          longitude: Number(position.coords.longitude.toFixed(5)),
          label: 'Device Current Location',
        });
        setGeoStatus(
          `Using live coordinates (${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}).`
        );
      },
      () => {
        setGeoCoords(null);
        setGeoStatus(
          `Location permission unavailable; using ${selectedPreset.label} coordinates instead.`
        );
      },
      { timeout: 6000 }
    );
  };

  const runSearch = async (queryText?: string) => {
    const finalQuery = (queryText ?? query).trim();
    const validation = validateMapsQueryRequest({
      query: finalQuery,
      latitude: activeLocation.latitude,
      longitude: activeLocation.longitude,
    });
    if (!validation.valid) {
      setErrorMsg(validation.errors.join(' '));
      return;
    }

    if (queryText) {
      setQuery(queryText);
    }

    setErrorMsg(null);
    setIsSearching(true);

    try {
      const response = await fetch('/api/maps-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: finalQuery,
          latitude: activeLocation.latitude,
          longitude: activeLocation.longitude,
          locationLabel: activeLocation.label,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || 'Google Maps grounding request failed.');
        return;
      }

      setResult(data as MapsGroundingResponse);
    } catch {
      setErrorMsg('Unable to reach server Maps grounding endpoint.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
              <MapPin className="h-5 w-5 text-[#0B1F3A]" aria-hidden="true" />
              Courts, Police Stations &amp; Legal Facilities Locator
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-3xl">
              Grounded with Google Maps via Gemini to locate Punjab District &amp; Sessions Courts, Lahore High Court Benches, police stations, PFSA forensic offices, and Bar rooms, displaying verified Google Maps place links and review snippets.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label htmlFor="maps-city-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Punjab Reference Jurisdiction
              </label>
              <select
                id="maps-city-select"
                value={selectedPresetId}
                onChange={(e) => {
                  setSelectedPresetId(e.target.value);
                  setGeoCoords(null);
                  setGeoStatus(null);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
              >
                {PUNJAB_CITY_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-7 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50"
              >
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                Use My Current Location
              </button>
              <span className="text-xs text-slate-600 flex items-center gap-1">
                <Compass className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>
                  {activeLocation.label} ({activeLocation.latitude.toFixed(4)},{' '}
                  {activeLocation.longitude.toFixed(4)})
                </span>
              </span>
            </div>
          </div>

          {geoStatus && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-3 py-1.5">
              {geoStatus}
            </p>
          )}

          <div>
            <label htmlFor="maps-query-input" className="block text-xs font-semibold text-slate-700 mb-1">
              Court, Police Station, Forensic Office, or Legal Institution Query
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="maps-query-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. District and Sessions Courts near Mall Road Lahore or Model Town Police Station"
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSearching}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#163661] disabled:opacity-50 shrink-0"
              >
                {isSearching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Search Google Maps</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {QUICK_COURT_QUERIES.map((presetQuery) => (
              <button
                key={presetQuery}
                type="button"
                disabled={isSearching}
                onClick={() => void runSearch(presetQuery)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[#0B1F3A] hover:text-[#0B1F3A] hover:bg-white transition-colors"
              >
                {presetQuery}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              {errorMsg}
            </div>
          )}
        </form>
      </section>

      {isSearching && (
        <section
          aria-live="polite"
          className="rounded-lg border border-slate-200 bg-white p-6 flex items-center gap-3 text-sm text-slate-700"
        >
          <Loader2 className="h-5 w-5 animate-spin text-[#0B1F3A]" aria-hidden="true" />
          <span>Querying Google Maps grounding around {activeLocation.label}...</span>
        </section>
      )}

      {!isSearching && result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Maps Grounding Markdown Overview */}
          <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Google Maps Grounded Overview
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Query: &ldquo;{result.query}&rdquo; · Reference: {result.locationUsed.label}
              </p>
            </div>
            <SimpleMarkdown text={result.markdownText} />
          </section>

          {/* Right: Extracted Google Maps Links & Review Snippets */}
          <section className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Google Maps Place Links ({result.places.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Extracted directly from Google Maps grounding chunks.
              </p>
            </div>

            {result.places.length === 0 ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                No direct Google Maps place chunks were returned for this query. Try adding a specific Punjab city or district court name.
              </p>
            ) : (
              <ul className="space-y-3">
                {result.places.map((place, idx) => (
                  <li
                    key={`${place.uri}-${idx}`}
                    className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                  >
                    <a
                      href={place.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 text-sm font-bold text-[#0B1F3A] underline hover:text-[#163661]"
                    >
                      <span>{place.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    </a>

                    {place.reviewSnippets.length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Maps Review Snippets
                        </p>
                        {place.reviewSnippets.map((snippet, sIdx) => (
                          <div key={sIdx} className="text-xs text-slate-700 space-y-0.5">
                            <p className="leading-relaxed">&ldquo;{snippet.text}&rdquo;</p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              {snippet.author && <span>— {snippet.author}</span>}
                              {snippet.uri && (
                                <a
                                  href={snippet.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#0B1F3A] underline hover:text-[#163661]"
                                >
                                  <span>View Snippet</span>
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
