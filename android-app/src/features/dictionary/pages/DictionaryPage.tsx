import { useMemo, useState } from 'react'
import { Hand, Search } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../dictionary.css'

type DictionaryFilter = 'all' | 'greeting' | 'daily'

interface DictionaryEntry {
  slug: string
  name: string
  topic: string
  level: string
  filter: Exclude<DictionaryFilter, 'all'>
}

const entries: DictionaryEntry[] = [
  {
    slug: 'xin-chao',
    name: 'Xin chào',
    topic: 'Chào hỏi',
    level: 'Cơ bản',
    filter: 'greeting',
  },
  {
    slug: 'cam-on',
    name: 'Cảm ơn',
    topic: 'Lịch sự',
    level: 'Cơ bản',
    filter: 'greeting',
  },
  {
    slug: 'giup-do',
    name: 'Giúp đỡ',
    topic: 'Khẩn cấp',
    level: 'Hằng ngày',
    filter: 'daily',
  },
  {
    slug: 'benh-vien',
    name: 'Bệnh viện',
    topic: 'Y tế',
    level: 'Địa điểm',
    filter: 'daily',
  },
]

const filters: Array<{
  id: DictionaryFilter
  label: string
}> = [
  {
    id: 'all',
    label: 'Tất cả',
  },
  {
    id: 'greeting',
    label: 'Chào hỏi',
  },
  {
    id: 'daily',
    label: 'Hằng ngày',
  },
]

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
}

export function DictionaryPage() {
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] =
    useState<DictionaryFilter>('all')

  const filteredEntries = useMemo(() => {
    const normalizedQuery = normalizeText(query.trim())

    return entries.filter((entry) => {
      const matchesFilter =
        activeFilter === 'all' ||
        entry.filter === activeFilter

      const searchableText = normalizeText(
        `${entry.name} ${entry.topic} ${entry.level}`,
      )

      const matchesQuery =
        !normalizedQuery ||
        searchableText.includes(normalizedQuery)

      return matchesFilter && matchesQuery
    })
  }, [activeFilter, query])

  return (
    <AppScreen activeNavigation="dictionary">
      <div className="dictionary-page">
        <header className="dictionary-header">
          <h1>Từ điển ký hiệu</h1>
        </header>

        <div className="dictionary-search">
          <Search size={17} aria-hidden="true" />

          <input
            type="search"
            value={query}
            placeholder="Tìm từ hoặc chủ đề"
            aria-label="Tìm từ hoặc chủ đề"
            onChange={(event) =>
              setQuery(event.target.value)
            }
          />
        </div>

        <div
          className="dictionary-filters"
          aria-label="Lọc từ điển theo chủ đề"
        >
          {filters.map((filter) => (
            <button
              key={filter.id}
              className={
                activeFilter === filter.id
                  ? 'is-active'
                  : ''
              }
              type="button"
              onClick={() =>
                setActiveFilter(filter.id)
              }
            >
              {filter.label}
            </button>
          ))}
        </div>

        <section
          className="dictionary-results"
          aria-labelledby="popular-title"
        >
          <h2 id="popular-title">
            {query || activeFilter !== 'all'
              ? 'Kết quả'
              : 'Phổ biến'}
          </h2>

          <div className="dictionary-list">
            {filteredEntries.map((entry) => (
              <Link
                key={entry.slug}
                className="dictionary-item"
                to={`/sign-detail/${entry.slug}`}
              >
                <span
                  className="dictionary-item__icon"
                  aria-hidden="true"
                >
                  <Hand
                    size={19}
                    strokeWidth={2}
                  />
                </span>

                <span className="dictionary-item__content">
                  <strong>{entry.name}</strong>

                  <small>
                    {entry.topic} · {entry.level}
                  </small>
                </span>
              </Link>
            ))}

            {filteredEntries.length === 0 && (
              <div className="dictionary-empty">
                <Search size={23} />

                <strong>
                  Không tìm thấy ký hiệu
                </strong>

                <p>
                  Thử tìm bằng từ khóa hoặc chủ đề khác.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppScreen>
  )
}