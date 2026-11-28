import {
  COURSE_FEED_LIMITS,
  LEARNING_MODES,
  type CourseFeedQuery,
  type PaginatedResponse,
  type PublicCourse
} from "@skillbridge/shared";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { CourseCard } from "../components/CourseCard";
import { ApiClientError } from "../services/apiClient";
import { fetchPublicCourses } from "../services/courseApi";

interface CourseFilters {
  search: string;
  category: string;
  learningMode: string;
  level: string;
}

function filtersFromParams(params: URLSearchParams): CourseFilters {
  return {
    search: params.get("search") ?? "",
    category: params.get("category") ?? "",
    learningMode: params.get("learningMode") ?? "",
    level: params.get("level") ?? ""
  };
}

function queryFromParams(params: URLSearchParams): CourseFeedQuery {
  const modeValue = params.get("learningMode");
  const learningMode = LEARNING_MODES.find((mode) => mode === modeValue);
  const pageValue = Number(params.get("page") ?? "1");
  const page = Number.isSafeInteger(pageValue) && pageValue > 0
    ? pageValue
    : 1;

  return {
    ...(params.get("search") ? { search: params.get("search") ?? "" } : {}),
    ...(params.get("category")
      ? { category: params.get("category") ?? "" }
      : {}),
    ...(learningMode ? { learningMode } : {}),
    ...(params.get("level") ? { level: params.get("level") ?? "" } : {}),
    page,
    pageSize: COURSE_FEED_LIMITS.defaultPageSize
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  return "Courses could not be loaded. Check your connection and try again.";
}

function CourseFiltersForm({
  initialFilters,
  onApply,
  onClear
}: {
  initialFilters: CourseFilters;
  onApply: (filters: CourseFilters) => void;
  onClear: () => void;
}) {
  const [filters, setFilters] = useState(initialFilters);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(filters);
  }

  return (
    <form
      className="course-filters"
      onSubmit={applyFilters}
      aria-label="Search and filter courses"
    >
      <label className="auth-field">
        Search courses
        <input
          type="search"
          maxLength={COURSE_FEED_LIMITS.searchMaxLength}
          value={filters.search}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              search: event.target.value
            }))
          }
          placeholder="Title, description, or learning objective"
        />
      </label>
      <label className="auth-field">
        Category
        <input
          value={filters.category}
          maxLength={80}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              category: event.target.value
            }))
          }
          placeholder="Enter a category"
        />
      </label>
      <label className="auth-field">
        Learning mode
        <select
          value={filters.learningMode}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              learningMode: event.target.value
            }))
          }
        >
          <option value="">All modes</option>
          <option value="online">Online</option>
          <option value="physical">In person</option>
          <option value="hybrid">Hybrid</option>
        </select>
      </label>
      <label className="auth-field">
        Level
        <input
          value={filters.level}
          maxLength={40}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              level: event.target.value
            }))
          }
          placeholder="Enter a level"
        />
      </label>
      <div className="course-filters__actions">
        <button className="button button--primary" type="submit">
          Apply filters
        </button>
        <button
          className="button button--secondary"
          type="button"
          onClick={onClear}
        >
          Clear filters
        </button>
      </div>
    </form>
  );
}

export function CourseCataloguePage() {
  const { accessToken, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryString = searchParams.toString();
  const query = useMemo(
    () => queryFromParams(new URLSearchParams(queryString)),
    [queryString]
  );
  const [reloadCount, setReloadCount] = useState(0);
  const requestKey = `${queryString}:${reloadCount}`;
  const [result, setResult] = useState<{
    requestKey: string;
    courses?: PaginatedResponse<PublicCourse>;
    error?: string;
  }>({ requestKey: "" });

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const controller = new AbortController();

    void fetchPublicCourses(query, accessToken, logout, controller.signal)
      .then((courses) => {
        if (!controller.signal.aborted) {
          setResult({ requestKey, courses });
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ requestKey, error: errorMessage(requestError) });
        }
      });

    return () => controller.abort();
  }, [accessToken, logout, query, requestKey]);

  const isLoading = result.requestKey !== requestKey;
  const courses =
    result.requestKey === requestKey ? result.courses ?? null : null;
  const error = result.requestKey === requestKey ? result.error ?? null : null;

  function applyFilters(filters: CourseFilters) {
    const params = new URLSearchParams();
    const search = filters.search.trim();
    const category = filters.category.trim();
    const level = filters.level.trim();

    if (search) {
      params.set("search", search);
    }
    if (category) {
      params.set("category", category);
    }
    const learningMode = LEARNING_MODES.find(
      (mode) => mode === filters.learningMode
    );
    if (learningMode) {
      params.set("learningMode", learningMode);
    }
    if (level) {
      params.set("level", level);
    }

    setSearchParams(params);
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams());
  }

  function goToPage(page: number) {
    const params = new URLSearchParams(queryString);
    params.set("page", String(page));
    setSearchParams(params);
  }

  return (
    <>
      <section className="course-catalogue-hero">
        <div className="container">
          <p className="eyebrow">Course catalogue</p>
          <h1>Discover published courses</h1>
          <p>
            Search real learning opportunities from instructors and approved
            institutions.
          </p>
        </div>
      </section>

      <section className="section course-catalogue-section">
        <div className="container">
          <CourseFiltersForm
            key={queryString}
            initialFilters={filtersFromParams(
              new URLSearchParams(queryString)
            )}
            onApply={applyFilters}
            onClear={clearFilters}
          />

          {isLoading && (
            <p className="course-status" role="status" aria-live="polite">
              Loading courses…
            </p>
          )}

          {error && (
            <div className="course-empty-state" role="alert">
              <h2>Courses are unavailable</h2>
              <p>{error}</p>
              <button
                className="button button--primary"
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                Try again
              </button>
            </div>
          )}

          {!isLoading && !error && courses?.items.length === 0 && (
            <div className="course-empty-state">
              <h2>No published courses found</h2>
              <p>
                Try a different search or clear the filters to see all
                published courses.
              </p>
              <button
                className="button button--primary"
                type="button"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            </div>
          )}

          {!isLoading && !error && courses && courses.items.length > 0 && (
            <>
              <div className="course-results-heading">
                <p>
                  {courses.pagination.totalItems}{" "}
                  {courses.pagination.totalItems === 1 ? "course" : "courses"}
                </p>
              </div>
              <div className="course-grid">
                {courses.items.map((course) => (
                  <CourseCard course={course} key={course.id} />
                ))}
              </div>
              <nav className="course-pagination" aria-label="Course pages">
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={!courses.pagination.hasPreviousPage}
                  onClick={() => goToPage(courses.pagination.page - 1)}
                >
                  Previous
                </button>
                <span aria-live="polite">
                  Page {courses.pagination.page} of{" "}
                  {courses.pagination.totalPages}
                </span>
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={!courses.pagination.hasNextPage}
                  onClick={() => goToPage(courses.pagination.page + 1)}
                >
                  Next
                </button>
              </nav>
            </>
          )}

          <p className="course-catalogue-back">
            Looking for learning formats?{" "}
            <Link to="/learning-opportunities">Explore the formats</Link>
          </p>
        </div>
      </section>
    </>
  );
}
