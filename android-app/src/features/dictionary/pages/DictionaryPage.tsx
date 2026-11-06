import { useEffect, useState, type FormEvent } from 'react'
import { Hand, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { AppScreen } from '../../../components/layout/AppScreen'
import { getCategories, getSigns } from '../catalog.service'
import type {
  CatalogCategory,
  CatalogSignsResult,
} from '../catalog.type'

import '../dictionary.css'

type LoadStatus = 'loading' | 'ready' | 'error'

interface SignsState {
  key: string
  status: LoadStatus
  result: CatalogSignsResult | null
  message: string
}

const PAGE_SIZE = 20

function readPage(value: string | null): number {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1

  const page = Number(value)

  return Number.isSafeInteger(page) ? page : 1
}

export function DictionaryPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const query = searchParams.get('q')?.trim() ?? ''
  const category = searchParams.get('category')?.trim() ?? ''
  const page = readPage(searchParams.get('page'))

  const [searchText, setSearchText] = useState(query)
  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [categoryStatus, setCategoryStatus] =
    useState<LoadStatus>('loading')
  const [categoryRetry, setCategoryRetry] = useState(0)
  const [signsRetry, setSignsRetry] = useState(0)

  const requestKey = JSON.stringify([
    query,
    category,
    page,
    signsRetry,
  ])

  const [signsState, setSignsState] = useState<SignsState>({
    key: '',
    status: 'loading',
    result: null,
    message: '',
  })

  const [previousQuery, setPreviousQuery] = useState(query)
  if (previousQuery !== query) {
    setPreviousQuery(query)
    setSearchText(query)
  }

  useEffect(() => {
    const controller = new AbortController()

    async function loadCategories() {
      try {
        const data = await getCategories(controller.signal)

        if (controller.signal.aborted) return

        setCategories(data)
        setCategoryStatus('ready')
      } catch {
        if (controller.signal.aborted) return

        setCategoryStatus('error')
      }
    }

    void loadCategories()

    return () => controller.abort()
  }, [categoryRetry])

  useEffect(() => {
    const controller = new AbortController()

    async function loadSigns() {
      try {
        const result = await getSigns(
          {
            q: query || undefined,
            category: category || undefined,
            page,
            pageSize: PAGE_SIZE,
          },
          controller.signal,
        )

        if (controller.signal.aborted) return

        setSignsState({
          key: requestKey,
          status: 'ready',
          result,
          message: '',
        })
      } catch {
        if (controller.signal.aborted) return

        setSignsState({
          key: requestKey,
          status: 'error',
          result: null,
          message:
            'Không tải được danh sách ký hiệu. Vui lòng kiểm tra kết nối rồi thử lại.',
        })
      }
    }

    void loadSigns()

    return () => controller.abort()
  }, [query, category, page, signsRetry, requestKey])

  const isCurrentRequest = signsState.key === requestKey
  const status = isCurrentRequest
    ? signsState.status
    : 'loading'

  const result =
    isCurrentRequest && status === 'ready'
      ? signsState.result
      : null

  const pagination = result?.pagination ?? null
  const returnTo = `/dictionary${
    searchParams.toString() ? `?${searchParams.toString()}` : ''
  }`

  const hasFilters = Boolean(query || category)

  function updateFilters(
    nextQuery: string,
    nextCategory: string,
    nextPage = 1,
  ) {
    const next = new URLSearchParams(searchParams)

    if (nextQuery) {
      next.set('q', nextQuery)
    } else {
      next.delete('q')
    }

    if (nextCategory) {
      next.set('category', nextCategory)
    } else {
      next.delete('category')
    }

    if (nextPage > 1) {
      next.set('page', String(nextPage))
    } else {
      next.delete('page')
    }

    setSearchParams(next)
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    updateFilters(searchText.trim(), category)
  }

  function resetFilters() {
    setSearchText('')
    updateFilters('', '')
  }

  return (
    <AppScreen activeNavigation="dictionary">
      <div className="dictionary-page">
        <header className="dictionary-header">
          <h1>Từ điển ký hiệu</h1>
        </header>

        <form
          className="dictionary-search"
          role="search"
          onSubmit={handleSearch}
        >
          <Search size={17} aria-hidden="true" />

          <input
            type="search"
            value={searchText}
            placeholder="Tìm từ hoặc chủ đề"
            aria-label="Tìm từ hoặc chủ đề"
            onChange={(event) => setSearchText(event.target.value)}
          />

          <button type="submit">Tìm</button>
        </form>

        <details className="dictionary-topics">
          <summary>Chủ đề: {categories.find(item => item.slug === category)?.name ?? (category || 'Tất cả')}</summary>
        <div
          className="dictionary-filters"
          role="group"
          aria-label="Lọc từ điển theo chủ đề"
        >
          <button
            className={!category ? 'is-active' : ''}
            type="button"
            aria-pressed={!category}
            onClick={() => updateFilters(query, '')}
          >
            Tất cả
          </button>

          {categories.map((item) => (
            <button
              key={item.id}
              className={category === item.slug ? 'is-active' : ''}
              type="button"
              aria-pressed={category === item.slug}
              onClick={() => updateFilters(query, item.slug)}
            >
              {item.name}
            </button>
          ))}
        </div>

        </details>

        {categoryStatus === 'loading' && (
          <AsyncState
            kind="loading"
            title="Đang tải chủ đề…"
          />
        )}

        {categoryStatus === 'error' && (
          <AsyncState
            kind="error"
            title="Không tải được chủ đề"
            description="Bạn vẫn có thể tìm kiếm ký hiệu."
            action={{
              label: 'Tải lại chủ đề',
              onClick: () => {
                setCategoryStatus('loading')
                setCategories([])
                setCategoryRetry((value) => value + 1)
              },
            }}
          />
        )}

        <section
          className="dictionary-results"
          aria-labelledby="dictionary-results-title"
        >
          <h2 id="dictionary-results-title">
            {hasFilters ? 'Kết quả tìm kiếm' : 'Danh sách ký hiệu'}
          </h2>

          {status === 'loading' && (
            <AsyncState
              kind="loading"
              title="Đang tải ký hiệu…"
            />
          )}

          {status === 'error' && (
            <AsyncState
              kind="error"
              title="Không tải được ký hiệu"
              description={signsState.message}
              action={{
                label: 'Thử lại',
                onClick: () => setSignsRetry((value) => value + 1),
              }}
            />
          )}

          {result && result.items.length === 0 && (
            <AsyncState
              kind="empty"
              title={
                hasFilters
                  ? 'Không tìm thấy ký hiệu phù hợp'
                  : 'Chưa có ký hiệu để hiển thị'
              }
              description={
                hasFilters
                  ? 'Thử từ khóa khác hoặc bỏ bộ lọc chủ đề.'
                  : 'Danh sách hiện chưa có dữ liệu.'
              }
              action={
                hasFilters
                  ? {
                      label: 'Xóa bộ lọc',
                      onClick: resetFilters,
                    }
                  : {
                      label: 'Tải lại',
                      onClick: () =>
                        setSignsRetry((value) => value + 1),
                    }
              }
            />
          )}

          {result && result.items.length > 0 && (
            <>
              <p role="status">
                {result.pagination.totalItems} ký hiệu
              </p>

              <div className="dictionary-list">
                {result.items.map((sign) => (
                  <Link
                    key={sign.id}
                    className="dictionary-item"
                    to={`/sign-detail/${encodeURIComponent(sign.id)}`}
                    state={{ from: returnTo }}
                  >
                    <span
                      className="dictionary-item__icon"
                      aria-hidden="true"
                    >
                      <Hand size={19} strokeWidth={2} />
                    </span>

                    <span className="dictionary-item__content">
                      <strong>{sign.word}</strong>
                      <small>{sign.category.name}</small>
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}

          {pagination &&
            (pagination.totalPages > 1 || page > 1) && (
              <nav
                className="catalog-pagination"
                aria-label="Phân trang từ điển"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() =>
                    updateFilters(query, category, page - 1)
                  }
                >
                  Trang trước
                </button>

                <span className="catalog-pagination__status" aria-live="polite">
                  Trang {pagination.page}
                  {pagination.totalPages > 0
                    ? ` / ${pagination.totalPages}`
                    : ''}
                </span>

                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() =>
                    updateFilters(query, category, page + 1)
                  }
                >
                  Trang sau
                </button>
              </nav>
            )}
        </section>
      </div>
    </AppScreen>
  )
}
