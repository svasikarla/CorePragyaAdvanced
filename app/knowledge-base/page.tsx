"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Plus, Search, Filter, SlidersHorizontal, Lightbulb, Globe,
  Bookmark, Trash2, ChevronRight, Mail, RefreshCw, FileText,
  AlertCircle, Info as InfoIcon, Brain, Map, FlashlightIcon as FlashCard,
  BarChart3, Zap, X, Network, MessageSquareText
} from "lucide-react"
import { useToast } from "@/components/ui/use-toast"
import { supabase } from "@/lib/supabase/client"
import { fetchKnowledgeEntries, KnowledgeStats, getSourceDisplay, getSourceIconName } from "@/lib/knowledge-utils"
import AppLayout from "@/components/layout/AppLayout"
import { KnowledgeTabs } from "@/components/knowledge/KnowledgeTabs"
import KnowledgeDisplay from "@/components/knowledge/KnowledgeDisplay"
import Link from "next/link"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import debounce from "lodash/debounce"
import { SearchBar } from "@/components/knowledge/SearchBar"
import { KnowledgeCard } from "@/components/knowledge/KnowledgeCard"
import ConceptMapViewer from "@/components/knowledge/ConceptMapViewer"
import { FilterButtons } from "@/components/knowledge/FilterButtons"
import { SortDropdown } from "@/components/knowledge/SortDropdown"
import { BulkActionsButton } from "@/components/knowledge/BulkActionsButton"
import { useEnhancedSearch } from "@/hooks/useEnhancedSearch"
import { SearchResultSummary } from "@/components/knowledge/EnhancedHighlightedText"
import { LoadingStates, InlineLoading, LoadingOverlay } from "@/components/knowledge/LoadingStates"
import { KnowledgeGridSkeleton } from "@/components/knowledge/KnowledgeCardSkeleton"
import { AnimatedWrapper, StaggeredList } from "@/components/ui/enhanced-animations"
import { initializeAccessibility, ScreenReaderAnnouncer } from "@/lib/accessibility-utils"
import { initializeWebVitals, usePerformanceMonitor } from "@/lib/performance-monitor"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import PdfUploadDialog from "@/components/knowledge/PdfUploadDialog"
import TextImportDialog from "@/components/knowledge/TextImportDialog"

// Smart Recommendations Component
interface SmartRecommendationsProps {
  currentEntry: any;
  allEntries: any[];
  onSelectEntry: (entry: any) => void;
  getCategoryColor: (category: string) => string;
}

const SmartRecommendations = ({ currentEntry, allEntries, onSelectEntry, getCategoryColor }: SmartRecommendationsProps) => {
  // Simple recommendation algorithm based on category and keywords
  const getRecommendations = () => {
    if (!currentEntry || !allEntries) return [];

    const recommendations = allEntries
      .filter(entry => entry.id !== currentEntry.id)
      .map(entry => {
        let score = 0;

        // Same category gets higher score
        if (entry.category === currentEntry.category) score += 3;

        // Check for common keywords in title and summary
        const currentWords = (currentEntry.title + ' ' + currentEntry.summary).toLowerCase().split(/\s+/);
        const entryWords = (entry.title + ' ' + entry.summary).toLowerCase().split(/\s+/);
        const commonWords = currentWords.filter(word =>
          word.length > 3 && entryWords.includes(word)
        );
        score += commonWords.length;

        return { ...entry, score };
      })
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return recommendations;
  };

  const recommendations = getRecommendations();

  if (recommendations.length === 0) return null;

  return (
    <div className="mt-4 p-4 bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg border border-purple-100">
      <h3 className="text-sm font-semibold text-purple-900 mb-3 flex items-center">
        <Lightbulb className="h-4 w-4 mr-2" />
        Recommended for You
      </h3>
      <div className="space-y-2">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className="flex items-center justify-between p-2 bg-white rounded border hover:shadow-sm transition-all cursor-pointer"
            onClick={() => onSelectEntry(rec)}
          >
            <div className="flex-1">
              <h4 className="text-sm font-medium text-gray-900 line-clamp-1">{rec.title}</h4>
              <div className="flex items-center space-x-2 mt-1">
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getCategoryColor(rec.category)}`}>
                  {rec.category}
                </span>
                <span className="text-xs text-gray-500">Match: {rec.score}</span>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-gray-400" />
          </div>
        ))}
      </div>
    </div>
  );
};

// Search Highlighting Component
interface HighlightedTextProps {
  text: string;
  searchQuery: string;
}

const HighlightedText = ({ text, searchQuery }: HighlightedTextProps) => {
  if (!searchQuery || !text) return <span>{text}</span>;

  const regex = new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = text.split(regex);

  return (
    <span>
      {parts.map((part, index) =>
        regex.test(part) ? (
          <mark key={index} className="bg-yellow-200 text-yellow-900 px-1 rounded">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </span>
  );
};

// Content Difficulty Indicator Component
interface DifficultyIndicatorProps {
  entry: any;
}

const DifficultyIndicator = ({ entry }: DifficultyIndicatorProps) => {
  // Simple algorithm to determine content difficulty
  const calculateDifficulty = () => {
    const textLength = (entry.summary || '').length;
    const titleComplexity = (entry.title || '').split(' ').length;

    if (textLength > 500 || titleComplexity > 8) return 'Advanced';
    if (textLength > 200 || titleComplexity > 5) return 'Intermediate';
    return 'Beginner';
  };

  const difficulty = calculateDifficulty();
  const colors = {
    'Beginner': 'bg-green-100 text-green-800',
    'Intermediate': 'bg-yellow-100 text-yellow-800',
    'Advanced': 'bg-red-100 text-red-800'
  };

  return (
    <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${colors[difficulty]}`}>
      {difficulty}
    </span>
  );
};

// Advanced Search Panel Component - Temporarily removed due to syntax issues

// Learning Analytics Dashboard Component - Simplified for debugging
const LearningAnalyticsDashboard = ({ entries, learningProgress }: { entries: any[]; learningProgress: any }) => {
  return (
    <div className="mb-6 bg-gradient-to-r from-indigo-50 via-purple-50 to-pink-50 p-6 rounded-lg border border-indigo-100">
      <h2 className="text-lg font-playfair font-bold text-indigo-900 mb-4">Learning Analytics</h2>
      <p>Analytics dashboard temporarily simplified</p>
    </div>
  );
};

// Learning Path Suggestions Component
interface LearningPathSuggestionsProps {
  entries: any[];
  onCreatePath: (path: any) => void;
}

const LearningPathSuggestions = ({ entries, onCreatePath }: LearningPathSuggestionsProps) => {
  // Generate learning paths based on categories and difficulty
  const generateLearningPaths = () => {
    const categories = [...new Set(entries.map(entry => entry.category))];

    return categories.map(category => {
      const categoryEntries = entries.filter(entry => entry.category === category);
      if (categoryEntries.length < 2) return null;

      // Sort by date (assuming newer content builds on older)
      const sortedEntries = categoryEntries.sort((a, b) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
      );

      return {
        category,
        title: `${category} Learning Path`,
        description: `Master ${category} concepts step by step`,
        entries: sortedEntries.slice(0, 4),
        estimatedTime: `${sortedEntries.length * 15} min`,
        difficulty: sortedEntries.length > 3 ? 'Advanced' : 'Beginner'
      };
    }).filter((p): p is NonNullable<typeof p> => p !== null);
  };

  const learningPaths = generateLearningPaths();

  if (learningPaths.length === 0) return null;

  return (
    <div className="mb-6 bg-gradient-to-r from-indigo-50 to-purple-50 p-6 rounded-lg border border-indigo-100">
      <h2 className="text-lg font-playfair font-bold text-indigo-900 mb-4 flex items-center">
        <Map className="h-5 w-5 mr-2" />
        Suggested Learning Paths
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {learningPaths.slice(0, 2).map((path) => (
          <div key={path.category} className="bg-white p-4 rounded-lg border border-indigo-200 shadow-sm">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="font-semibold text-gray-900">{path.title}</h3>
                <p className="text-sm text-gray-600 mt-1">{path.description}</p>
              </div>
              <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${path.difficulty === 'Advanced' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'
                }`}>
                {path.difficulty}
              </span>
            </div>

            <div className="space-y-2 mb-3">
              {path.entries.slice(0, 3).map((entry, index) => (
                <div key={entry.id} className="flex items-center text-sm">
                  <div className="flex items-center justify-center w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-medium mr-3">
                    {index + 1}
                  </div>
                  <span className="text-gray-700 line-clamp-1">{entry.title}</span>
                </div>
              ))}
              {path.entries.length > 3 && (
                <div className="text-xs text-gray-500 ml-9">
                  +{path.entries.length - 3} more articles
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">{path.estimatedTime} estimated</span>
              <Button
                size="sm"
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => onCreatePath(path)}
              >
                Start Path
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// Content Preview Component for Hover Cards
interface ContentPreviewProps {
  entry: any;
  onQuickAction: (action: string, entry: any) => void;
  getCategoryColor: (category: string) => string;
}

const ContentPreview = ({ entry, onQuickAction, getCategoryColor }: ContentPreviewProps) => {
  return (
    <div className="w-80 p-4">
      <div className="space-y-3">
        <div>
          <h3 className="font-semibold text-base text-gray-900 mb-1">{entry.title}</h3>
          <div className="flex items-center space-x-2 mb-2">
            <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${getCategoryColor(entry.category)}`}>
              {entry.category}
            </span>
            <span className="text-xs text-gray-500">
              {new Date(entry.date).toLocaleDateString()}
            </span>
          </div>
        </div>

        <div className="bg-gray-50 rounded-lg p-3 border">
          {entry.summaryJson ? (
            <div className="space-y-1">
              {entry.summaryJson.key_points?.slice(0, 2).map((point: string, index: number) => (
                <div key={index} className="flex items-start">
                  <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 mt-1.5 mr-2 shrink-0"></div>
                  <p className="text-xs text-gray-700 line-clamp-2">{point}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-700 line-clamp-3">{entry.summary}</p>
          )}
        </div>

        <div className="flex space-x-2 pt-2 border-t">
          <Button
            size="sm"
            variant="outline"
            className="flex-1 h-8 text-xs"
            onClick={() => onQuickAction('flashcards', entry)}
          >
            <FlashCard className="h-3 w-3 mr-1" />
            Flashcards
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1 h-8 text-xs"
            onClick={() => onQuickAction('map', entry)}
          >
            <Map className="h-3 w-3 mr-1" />
            Map
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1 h-8 text-xs"
            onClick={() => onQuickAction('ask', entry)}
          >
            <Brain className="h-3 w-3 mr-1" />
            Ask
          </Button>
        </div>
      </div>
    </div>
  );
};

// Learning Progress Indicator Component
interface LearningProgressIndicatorProps {
  entryId: string;
  progress: any;
}

const LearningProgressIndicator = ({ entryId, progress }: LearningProgressIndicatorProps) => {
  if (!progress) return null;

  const { flashcardsGenerated, conceptMapCreated, questionsAsked, completionPercentage, lastStudied } = progress;

  return (
    <div className="mt-3 p-3 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-lg border border-indigo-100">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-indigo-700">Learning Progress</span>
        <span className="text-xs text-indigo-600">{completionPercentage}% complete</span>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-indigo-100 rounded-full h-2 mb-3">
        <div
          className="bg-gradient-to-r from-indigo-500 to-purple-500 h-2 rounded-full transition-all duration-300"
          style={{ width: `${completionPercentage}%` }}
        ></div>
      </div>

      {/* Activity Indicators */}
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center space-x-3">
          <div className={`flex items-center ${flashcardsGenerated ? 'text-green-600' : 'text-gray-400'}`}>
            <FlashCard className="h-3 w-3 mr-1" />
            <span>Flashcards</span>
            {flashcardsGenerated && <span className="ml-1">✓</span>}
          </div>
          <div className={`flex items-center ${conceptMapCreated ? 'text-green-600' : 'text-gray-400'}`}>
            <Map className="h-3 w-3 mr-1" />
            <span>Concept Map</span>
            {conceptMapCreated && <span className="ml-1">✓</span>}
          </div>
          <div className={`flex items-center ${questionsAsked > 0 ? 'text-blue-600' : 'text-gray-400'}`}>
            <Brain className="h-3 w-3 mr-1" />
            <span>{questionsAsked} Q&A</span>
          </div>
        </div>
        {lastStudied && (
          <span className="text-gray-500">
            Last studied {Math.floor((Date.now() - lastStudied.getTime()) / (1000 * 60 * 60 * 24))}d ago
          </span>
        )}
      </div>
    </div>
  );
};

// Create a helper component to render the summary JSON as bullet points
interface SummaryBulletsProps {
  summaryJson: any;
}

const SummaryBullets = ({ summaryJson }: SummaryBulletsProps) => {
  // If summaryJson is not available, fall back to plain text
  if (!summaryJson) {
    return null;
  }

  let allPoints = [];

  // Handle the expected format with key_points, main_ideas, and insights arrays
  if (typeof summaryJson === 'object') {
    // Check if it's the expected format with arrays
    if (Array.isArray(summaryJson.key_points) ||
      Array.isArray(summaryJson.main_ideas) ||
      Array.isArray(summaryJson.insights)) {

      const keyPoints = Array.isArray(summaryJson.key_points) ? summaryJson.key_points : [];
      const mainIdeas = Array.isArray(summaryJson.main_ideas) ? summaryJson.main_ideas : [];
      const insights = Array.isArray(summaryJson.insights) ? summaryJson.insights : [];

      allPoints = [...keyPoints, ...mainIdeas, ...insights];
    }
    // Handle the numeric key format (1, 2, 3, etc.)
    else {
      // Convert numeric keys to an array of values
      allPoints = Object.keys(summaryJson)
        .filter(key => !isNaN(Number(key))) // Only include numeric keys
        .sort((a, b) => Number(a) - Number(b)) // Sort numerically
        .map(key => summaryJson[key]);
    }
  }

  // Limit to prevent overcrowding
  allPoints = allPoints.slice(0, 3);

  if (allPoints.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      {allPoints.map((point, index) => (
        <div key={index} className="flex items-start">
          <div className="h-2 w-2 rounded-full bg-indigo-500 mt-1.5 mr-3 shrink-0 shadow-sm"></div>
          <p className="text-sm text-gray-700 line-clamp-2 leading-relaxed">{point}</p>
        </div>
      ))}
    </div>
  );
};

// Update the initialEntries to include summaryJson for the mock data
const initialEntries = [
  {
    id: "1",
    title: "The Future of Artificial Intelligence in Education",
    source: "https://example.com/ai-education",
    summary:
      "This article explores how AI is transforming educational methodologies, enabling personalized learning experiences, and helping educators identify knowledge gaps. Key points include adaptive learning systems, automated grading, and AI tutors.",
    summaryJson: {
      key_points: [
        "AI enables personalized learning experiences",
        "Adaptive learning systems adjust to student needs",
        "Automated grading saves educator time"
      ],
      main_ideas: [
        "AI is transforming educational methodologies",
        "Technology helps identify knowledge gaps"
      ],
      insights: [
        "AI tutors provide 24/7 learning support"
      ]
    },
    date: "2023-04-15",
    type: "url",
    category: "Artificial Intelligence",
  },
  {
    id: "2",
    title: "Cognitive Science: Memory Formation and Retention",
    source: "https://example.com/cognitive-science",
    summary:
      "A comprehensive overview of how memories are formed, stored, and retrieved in the human brain. The article discusses the role of the hippocampus, the difference between short-term and long-term memory, and practical techniques to improve retention.",
    summaryJson: {
      key_points: [
        "Hippocampus plays crucial role in memory formation",
        "Short-term and long-term memory use different mechanisms",
        "Spaced repetition improves retention"
      ],
      main_ideas: [
        "Memory formation involves complex neural processes",
        "Different types of memories are stored differently"
      ],
      insights: [
        "Sleep is essential for memory consolidation"
      ]
    },
    date: "2023-03-22",
    type: "url",
    category: "Science",
  },
  {
    id: "3",
    title: "Weekly Research Update: Knowledge Mapping Techniques",
    source: "research@institute.edu",
    summary:
      "This email summarizes recent research on knowledge mapping techniques, including concept mapping, mind mapping, and knowledge graphs. It highlights how these techniques can be used to visualize complex relationships between ideas and enhance understanding.",
    summaryJson: {
      key_points: [
        "Concept mapping helps organize hierarchical knowledge",
        "Mind mapping is effective for brainstorming",
        "Knowledge graphs represent semantic relationships"
      ],
      main_ideas: [
        "Visual techniques enhance understanding of complex topics",
        "Different mapping methods serve different purposes"
      ],
      insights: [
        "Combining multiple mapping techniques yields best results"
      ]
    },
    date: "2023-05-01",
    type: "email",
    category: "Education",
  },
]





// Add a debug component to check the structure of the entries
// Add this component temporarily for debugging
const DebugEntries = ({ entries }: { entries: any[] }) => {
  if (process.env.NODE_ENV !== 'development') return null;

  return (
    <div className="hidden">
      <pre>{JSON.stringify(entries[0]?.summaryJson, null, 2)}</pre>
    </div>
  );
};

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="p-4 rounded-full bg-slate-100 mb-4">
        <Brain className="h-7 w-7 text-slate-400" />
      </div>
      <h3 className="text-sm font-semibold text-slate-700 mb-1">No entries found</h3>
      <p className="text-xs text-slate-400 max-w-xs">
        Try adjusting your filters, or add new content to your knowledge base.
      </p>
    </div>
  );
}

export default function KnowledgeBase() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const { startTimer, endTimer } = usePerformanceMonitor()

  // Memoized category color functions for performance
  const getCategoryColor = useMemo(() => (category: string): string => {
    switch (category) {
      case 'Science': return 'bg-blue-100 text-blue-800';
      case 'Technology': return 'bg-purple-100 text-purple-800';
      case 'Artificial Intelligence': return 'bg-indigo-100 text-indigo-800';
      case 'Business': return 'bg-green-100 text-green-800';
      case 'Health': return 'bg-red-100 text-red-800';
      case 'Education': return 'bg-yellow-100 text-yellow-800';
      case 'Politics': return 'bg-orange-100 text-orange-800';
      case 'Environment': return 'bg-emerald-100 text-emerald-800';
      case 'Arts': return 'bg-pink-100 text-pink-800';
      case 'Sports': return 'bg-lime-100 text-lime-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  }, []);

  const getCategoryColorValue = useMemo(() => (category: string): string => {
    switch (category) {
      case 'Science': return '#dbeafe'; // blue-100
      case 'Technology': return '#f3e8ff'; // purple-100
      case 'Artificial Intelligence': return '#e0e7ff'; // indigo-100
      case 'Business': return '#dcfce7'; // green-100
      case 'Health': return '#fee2e2'; // red-100
      case 'Education': return '#fef9c3'; // yellow-100
      case 'Politics': return '#ffedd5'; // orange-100
      case 'Environment': return '#d1fae5'; // emerald-100
      case 'Arts': return '#fce7f3'; // pink-100
      case 'Sports': return '#ecfccb'; // lime-100
      default: return '#f3f4f6'; // gray-100
    }
  }, []);
  const [entries, setEntries] = useState<any[]>([]) // Initialize as empty array instead of undefined
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState(null)
  const [typeFilter, setTypeFilter] = useState('all')
  const [bookmarkFilter, setBookmarkFilter] = useState(false)
  const [sortOrder, setSortOrder] = useState('newest')
  const [url, setUrl] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [deletingEntries, setDeletingEntries] = useState<Set<string>>(new Set())
  const [isFetchingEntries, setIsFetchingEntries] = useState(false)
  const [knowledgeStats, setKnowledgeStats] = useState<KnowledgeStats>({
    totalEntries: 0,
    categoryCounts: {},
    recentEntries: [],
    topCategory: 'None',
    topCategoryCount: 0
  })
  const { toast } = useToast()
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("")

  // Add all new state variables here, at the top level with other state declarations
  const [selectedEntry, setSelectedEntry] = useState(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [rawText, setRawText] = useState("")
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const [isAddPdfOpen, setIsAddPdfOpen] = useState(false)
  const [isAddUrlOpen, setIsAddUrlOpen] = useState(false)
  const [isImportTextOpen, setIsImportTextOpen] = useState(false)

  // Bulk selection state
  const [selectedEntries, setSelectedEntries] = useState<string[]>([])
  const [isBulkMode, setIsBulkMode] = useState(false)

  // Advanced search state - temporarily removed

  // Learning progress state
  const [learningProgress, setLearningProgress] = useState<Record<string, {
    flashcardsGenerated: boolean;
    conceptMapCreated: boolean;
    questionsAsked: number;
    lastStudied: Date | null;
    completionPercentage: number;
  }>>({})

  // Flashcard modal state
  const [flashcardModal, setFlashcardModal] = useState<{
    open: boolean;
    entryTitle: string;
    cards: { question: string; answer: string }[];
    currentIndex: number;
    showAnswer: boolean;
  }>({ open: false, entryTitle: '', cards: [], currentIndex: 0, showAnswer: false })

  // Concept map modal state
  const [conceptMapModal, setConceptMapModal] = useState<{
    open: boolean;
    entryTitle: string;
    data: { centralConcept: string; nodes: { id: string; label: string; description: string }[]; edges: { from: string; to: string; label: string }[] } | null;
  }>({ open: false, entryTitle: '', data: null })

  // Ask AI modal state
  const [askAIModal, setAskAIModal] = useState<{
    open: boolean;
    entry: any;
    question: string;
    answer: string;
    isLoading: boolean;
  }>({ open: false, entry: null, question: '', answer: '', isLoading: false })

  // Create a debounced function for search - but we'll only use it for specific events
  const debouncedSetSearchQuery = useCallback(
    debounce((query) => {
      setIsSearching(false);
      setDebouncedSearchQuery(query);
    }, 300),
    []
  )

  // Handle search input changes with loading state
  const handleSearchChange = useCallback((query: string) => {
    setSearchQuery(query);
    if (query.trim()) {
      setIsSearching(true);
    } else {
      setIsSearching(false);
    }
    debouncedSetSearchQuery(query);
  }, [debouncedSetSearchQuery]);

  // Auto-search is now handled directly in the onChange event

  useEffect(() => {
    // Initialize accessibility and performance monitoring
    initializeAccessibility();
    initializeWebVitals();

    const getUser = async () => {
      // Use a more defensive approach for timing
      const timerName = 'initial_load';

      try {
        startTimer(timerName);

        const { data: { session } } = await supabase.auth.getSession()

        if (!session) {
          router.push('/login')
          return
        }

        setUser(session.user)
        await fetchKnowledgeBaseEntries(session.user.id)
        setLoading(false)

        // Announce page load to screen readers
        ScreenReaderAnnouncer.announce('Knowledge base loaded successfully');
      } catch (error: any) {
        console.error('Error during initial load:', error);
      } finally {
        // Always try to end the timer, but handle the case where it wasn't started
        try {
          endTimer(timerName);
        } catch (timerError) {
          // Timer wasn't started, ignore the error
        }
      }
    }

    getUser()
  }, [router]) // Remove startTimer and endTimer from dependencies

  const fetchKnowledgeBaseEntries = useCallback(async (userId: string) => {
    // Prevent multiple simultaneous calls
    if (isFetchingEntries) {
      console.log('Already fetching entries, skipping duplicate call');
      return;
    }

    setIsFetchingEntries(true);

    try {
      const { entries, stats, error } = await fetchKnowledgeEntries(userId);

      console.log('Fetched entries:', entries);
      console.log('Stats:', stats);

      if (error) {
        console.error('Error from fetchKnowledgeEntries:', error);
        toast({
          title: "Error loading entries",
          description: "Failed to load your knowledge base entries.",
          variant: "destructive",
        });
        // Return early but ensure entries is set to an empty array
        setEntries([]);
        return;
      }

      // Make sure entries is always an array
      setEntries(entries || []);
      setKnowledgeStats(stats || {
        totalEntries: 0,
        categoryCounts: {},
        recentEntries: [],
        topCategory: 'None',
        topCategoryCount: 0
      });
    } catch (error: any) {
      console.error('Error in fetchKnowledgeBaseEntries:', error);
      // Ensure entries is set to an empty array on error
      setEntries([]);
      toast({
        title: "Error loading entries",
        description: "Failed to load your knowledge base entries.",
        variant: "destructive",
      });
    } finally {
      setIsFetchingEntries(false);
    }
  }, [isFetchingEntries]); // Add dependencies for useCallback

  const handleSignOut = () => {
    supabase.auth.signOut().then(() => {
      window.location.href = "/login"
    })
  }

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url) return

    setIsLoading(true)

    try {
      // Get the current session
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        throw new Error('You must be logged in to add URLs');
      }

      console.log('Adding URL:', url);
      console.log('User ID:', session.user.id);

      // Call our API endpoint with the auth token
      const response = await fetch('/api/process-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ url }),
      });

      // Handle non-OK responses
      if (!response.ok) {
        let errorMessage = 'Failed to process URL';
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch (jsonError) {
          console.error('Error parsing error response:', jsonError);
        }
        throw new Error(errorMessage);
      }

      // Parse the response
      let responseData;
      try {
        const jsonResponse = await response.json();
        responseData = jsonResponse.data;

        console.log('Response data:', responseData);

        if (!responseData || !responseData.id || !responseData.summary_text) {
          throw new Error('Invalid response data from server');
        }
      } catch (jsonError) {
        console.error('Error parsing response:', jsonError);
        throw new Error('Failed to parse server response');
      }

      // Create a new entry for the UI
      const newEntry = {
        id: responseData.id,
        title: responseData.title || responseData.summary_text.split('.')[0] || 'Untitled', // Use title or first sentence as title with fallback
        source: url,
        summary: responseData.summary_text,
        summaryJson: responseData.summary_json, // Include the summary_json field
        date: new Date().toISOString().split("T")[0],
        type: "url",
        category: responseData.category || 'Uncategorized', // Include the category
      };

      console.log('New entry created:', newEntry);

      // Update the entries state with the new entry
      setEntries(prevEntries => [newEntry, ...prevEntries]);
      setUrl("");

      // Refresh the knowledge base to ensure we have the latest data
      if (user?.id) {
        await fetchKnowledgeBaseEntries(user.id);
      }

      toast({
        title: "URL added to Knowledge Base",
        description: "The content has been successfully summarized and added to your knowledge base.",
      });
      setIsAddUrlOpen(false); // Close dialog on success
    } catch (error: any) {
      console.error('Error adding URL:', error);
      toast({
        title: "Error adding URL",
        description: error.message || "Failed to add URL. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleTextImportEntryAdded = useCallback((row: Record<string, unknown>) => {
    const formattedEntry = {
      id: String(row.id || ''),
      title: String(row.title || 'Untitled'),
      source: String(row.source_ref || row.source_type || 'Unknown'),
      summary: String(row.summary_text || ''),
      summaryJson: row.summary_json || null,
      date: typeof row.created_at === 'string'
        ? new Date(row.created_at).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0],
      created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
      type: String(row.source_type || 'note'),
      category: String(row.category || 'Uncategorized'),
      is_bookmarked: Boolean(row.is_bookmarked),
    };
    setEntries((prev) => [formattedEntry, ...prev.filter((e) => e.id !== formattedEntry.id)]);
    if (user?.id) {
      void fetchKnowledgeBaseEntries(user.id);
    }
  }, [user?.id, fetchKnowledgeBaseEntries]);

  const handleRefreshFromEmail = async () => {
    setIsRefreshing(true);

    try {
      // Get the current session
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        throw new Error('You must be logged in to refresh from email');
      }

      // Call our API endpoint with the auth token
      const response = await fetch('/api/refresh-from-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        }
      });

      if (!response.ok) {
        const errorData = await response.json();

        // Handle OAuth authentication errors specifically
        if (errorData.authRequired) {
          toast({
            title: "Gmail Authentication Required",
            description: "Please set up Gmail integration first.",
            action: (
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open('/setup/gmail', '_blank')}
              >
                Setup Gmail
              </Button>
            ),
          });
          return;
        }

        throw new Error(errorData.error || 'Failed to refresh from email');
      }

      const data = await response.json();

      // Refresh the knowledge base entries
      if (user?.id) {
        await fetchKnowledgeBaseEntries(user.id);
      }

      // Show success message with details
      toast({
        title: "Email Refresh Complete",
        description: data.message || `Processed ${data.processed} URLs from emails`,
      });

      // If there were any errors, show a more detailed message
      if (data.errors > 0) {
        toast({
          title: `${data.errors} errors occurred`,
          description: "Some URLs could not be processed. Check the console for details.",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      console.error('Error refreshing from email:', error);
      toast({
        title: "Error refreshing from email",
        description: error.message || "Failed to refresh from email. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    // Add to deleting set
    setDeletingEntries(prev => new Set(prev).add(id));

    try {
      // Delete from Supabase
      const { error } = await supabase
        .from('knowledgebase')
        .delete()
        .eq('id', id);

      if (error) throw error;

      // Update UI
      setEntries(entries.filter((entry) => entry.id !== id));

      toast({
        title: "Entry removed",
        description: "The entry has been removed from your knowledge base.",
      });
    } catch (error: any) {
      console.error('Error deleting entry:', error);
      toast({
        title: "Error removing entry",
        description: "Failed to remove the entry. Please try again.",
        variant: "destructive",
      });
    } finally {
      // Remove from deleting set
      setDeletingEntries(prev => {
        const newSet = new Set(prev);
        newSet.delete(id);
        return newSet;
      });
    }
  };

  const handleBookmarkEntry = async (id: string, currentlyBookmarked: boolean) => {
    const newState = !currentlyBookmarked;
    // Optimistic update
    setEntries((prev: any[]) =>
      prev.map((e: any) => e.id === id ? { ...e, is_bookmarked: newState } : e)
    );
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");
      const res = await fetch("/api/bookmark", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ id, bookmarked: newState }),
      });
      if (!res.ok) throw new Error("Failed");
      toast({ title: newState ? "Bookmarked" : "Bookmark removed" });
    } catch {
      // Revert on failure
      setEntries((prev: any[]) =>
        prev.map((e: any) => e.id === id ? { ...e, is_bookmarked: currentlyBookmarked } : e)
      );
      toast({ title: "Error", description: "Could not update bookmark.", variant: "destructive" });
    }
  };

  // Use enhanced search for better search results
  const { searchResults, searchStats } = useEnhancedSearch({
    entries: entries || [],
    searchQuery: debouncedSearchQuery
  });

  // Memoized filtered entries calculation for performance
  const filteredEntries = useMemo(() => {
    if (!entries) return [];

    // Start with search results (which includes all entries if no search query)
    return searchResults
      .filter((entry) => {
        // Category filter
        const matchesCategory = !selectedCategory || entry.category === selectedCategory;

        // Type filter
        const matchesType = typeFilter === 'all' || entry.type === typeFilter;

        // Bookmark filter
        const matchesBookmark = !bookmarkFilter || (entry as any).is_bookmarked === true;

        return matchesCategory && matchesType && matchesBookmark;
      })
      .sort((a, b) => {
        // If we have search scores and there's a search query, prioritize by relevance first
        if (debouncedSearchQuery && a.searchScore !== undefined && b.searchScore !== undefined) {
          const scoreDiff = (a.searchScore || 0) - (b.searchScore || 0);
          if (Math.abs(scoreDiff) > 0.1) { // Only use score if there's a meaningful difference
            return scoreDiff;
          }
        }

        // Then apply secondary sorting
        if (sortOrder === 'newest') {
          return new Date(b.date).getTime() - new Date(a.date).getTime();
        } else if (sortOrder === 'oldest') {
          return new Date(a.date).getTime() - new Date(b.date).getTime();
        } else if (sortOrder === 'popular') {
          return ((b as any).viewCount || 0) - ((a as any).viewCount || 0);
        }
        return 0;
      });
  }, [entries, searchResults, selectedCategory, typeFilter, bookmarkFilter, debouncedSearchQuery, sortOrder]);

  // Announce search results to screen readers
  useEffect(() => {
    if (debouncedSearchQuery && !isSearching) {
      const resultCount = filteredEntries.length;
      const message = resultCount === 0
        ? `No results found for "${debouncedSearchQuery}"`
        : `Found ${resultCount} result${resultCount === 1 ? '' : 's'} for "${debouncedSearchQuery}"`;

      ScreenReaderAnnouncer.announce(message);
    }
  }, [filteredEntries.length, debouncedSearchQuery, isSearching]);

  if (loading) {
    return (
      <AppLayout user={user}>
        <LoadingStates type="skeleton" />
      </AppLayout>
    )
  }

  // Improve the SearchAndFilters component for better usability
  const SearchAndFilters = () => {
    const uniqueCategories = [...new Set(entries.map(entry => entry.category))].filter(Boolean);

    return (
      <div className="mb-4 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchBar
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            onClearSearch={() => {
              setSearchQuery('');
              setDebouncedSearchQuery('');
              setIsSearching(false);
            }}
            onDebouncedSearchChange={debouncedSetSearchQuery}
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* Quick Filter Buttons */}
            <FilterButtons
              typeFilter={typeFilter}
              onTypeFilterChange={setTypeFilter}
            />

            {/* Bookmark filter pill */}
            <button
              onClick={() => setBookmarkFilter(!bookmarkFilter)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                bookmarkFilter
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-white text-slate-600 border-slate-200 hover:border-amber-400 hover:text-amber-600"
              }`}
            >
              <Bookmark size={12} className={bookmarkFilter ? "fill-white" : ""} />
              Bookmarked
            </button>

            {/* Sort and Actions */}
            <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
              <SortDropdown
                sortOrder={sortOrder}
                onSortOrderChange={setSortOrder}
              />
              <BulkActionsButton
                isBulkMode={isBulkMode}
                onToggleBulkMode={() => {
                  setIsBulkMode(!isBulkMode);
                  setSelectedEntries([]);
                }}
              />
            </div>
          </div>
        </div>

        {uniqueCategories.length > 0 && (
          <div className="bg-white p-4 rounded-lg border border-indigo-100 shadow-sm">
            <fieldset>
              <legend className="text-sm font-medium text-gray-700 mb-3">Filter by Category</legend>
              <div className="flex flex-wrap gap-2 sm:gap-3" role="group" aria-label="Category filter options">
                <Button
                  variant={selectedCategory === null ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedCategory(null)}
                  className={`min-h-[44px] h-auto px-4 rounded-full transition-all ${selectedCategory === null ? 'bg-indigo-600 hover:bg-indigo-700 shadow-sm' : 'hover:bg-indigo-50 border-indigo-200'} focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2`}
                  aria-label="Show all categories"
                  aria-pressed={selectedCategory === null}
                >
                  All Categories
                </Button>
                {uniqueCategories.map(category => (
                  <Button
                    key={category}
                    variant={selectedCategory === category ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSelectedCategory(category)}
                    className={`min-h-[44px] h-auto px-4 rounded-full transition-all ${selectedCategory === category ? 'bg-indigo-600 hover:bg-indigo-700 shadow-sm' : 'hover:bg-indigo-50 border-indigo-200'} focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2`}
                    aria-label={`Filter by ${category} category`}
                    aria-pressed={selectedCategory === category}
                  >
                    {category}
                  </Button>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </div>
    );
  };

  // Consolidated Action Toolbar Component
  const ActionToolbar = () => {
    return (
      <div className="mb-8 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
              Knowledge Base
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage and explore your saved content.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
                  <Plus className="mr-2 h-4 w-4" />
                  Add Content
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setIsAddUrlOpen(true)}>
                  <Globe className="mr-2 h-4 w-4 text-indigo-500" />
                  <span>Add from URL</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleRefreshFromEmail}>
                  <Mail className="mr-2 h-4 w-4 text-purple-500" />
                  <span>Import from Email</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsAddPdfOpen(true)}>
                  <FileText className="mr-2 h-4 w-4 text-red-500" />
                  <span>Upload PDF</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsImportTextOpen(true)}>
                  <MessageSquareText className="mr-2 h-4 w-4 text-emerald-600" />
                  <span>Import Text / Messages</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <KnowledgeTabs active="library" />

        {/* Knowledge Stats Bar */}
        {knowledgeStats.totalEntries > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-sm font-semibold">
              <BarChart3 className="h-3.5 w-3.5" />
              {knowledgeStats.totalEntries} {knowledgeStats.totalEntries === 1 ? 'article' : 'articles'}
            </span>
            <span className="h-4 w-px bg-slate-200 mx-0.5" />
            {Object.entries(knowledgeStats.categoryCounts)
              .sort(([, a], [, b]) => b - a)
              .map(([category, count]) => (
                <button
                  key={category}
                  onClick={() => setSelectedCategory(selectedCategory === category ? null : (category as any))}
                  title={`Filter by ${category}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all border ${
                    selectedCategory === category
                      ? 'border-indigo-400 bg-indigo-50 text-indigo-700 shadow-sm ring-1 ring-indigo-300'
                      : `${getCategoryColor(category)} border-transparent hover:border-slate-300`
                  }`}
                >
                  {category}
                  <span className="font-bold tabular-nums">{count}</span>
                </button>
              ))}
          </div>
        )}

        {/* URL Input Dialog - Controlled */}
        <Dialog open={isAddUrlOpen} onOpenChange={setIsAddUrlOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Web Content</DialogTitle>
              <DialogDescription>
                Paste a URL to summarize and save to your knowledge base.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddUrl} className="space-y-4 pt-4">
              <Input
                type="url"
                placeholder="https://example.com/article"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
                autoFocus
              />
              <div className="flex justify-end">
                <Button type="submit" disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    'Add URL'
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <SearchBar
              searchQuery={searchQuery}
              onSearchChange={handleSearchChange}
              onClearSearch={() => {
                setSearchQuery('');
                setDebouncedSearchQuery('');
                setIsSearching(false);
              }}
              onDebouncedSearchChange={debouncedSetSearchQuery}
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <FilterButtons
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
              />

              <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
                <SortDropdown
                  sortOrder={sortOrder}
                  onSortOrderChange={setSortOrder}
                />
                <BulkActionsButton
                  isBulkMode={isBulkMode}
                  onToggleBulkMode={() => {
                    setIsBulkMode(!isBulkMode);
                    setSelectedEntries([]);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Category Pills */}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant={selectedCategory === null ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedCategory(null)}
              className={`rounded-full text-xs h-8 ${selectedCategory === null ? 'bg-gray-900 text-white hover:bg-gray-800' : 'text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              All
            </Button>
            {[...new Set(entries.map(entry => entry.category))].filter(Boolean).map(category => (
              <Button
                key={category}
                variant={selectedCategory === category ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full text-xs h-8 ${selectedCategory === category
                  ? 'bg-indigo-100 text-indigo-800 border-indigo-200 hover:bg-indigo-200'
                  : 'text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
              >
                {category}
              </Button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // Add this function to handle the Read More button click
  const handleReadMore = async (entry: any) => {
    setSelectedEntry(entry);
    setIsDetailOpen(true);
    setIsLoadingDetail(true);

    try {
      // Fetch the raw_text from Supabase
      const { data, error } = await supabase
        .from('knowledgebase')
        .select('raw_text')
        .eq('id', entry.id)
        .single();

      if (error) throw error;

      // Format the raw text - split into paragraphs
      const formattedText = data.raw_text
        ? data.raw_text
          .split('\n')
          .filter((para: string) => para.trim().length > 0)
          .join('\n\n')
        : "No content available";

      setRawText(formattedText);
    } catch (error: any) {
      console.error('Error fetching entry details:', error);
      setRawText("Failed to load content. Please try again.");
      toast({
        title: "Error loading content",
        description: "Could not load the full content for this entry.",
        variant: "destructive",
      });
    } finally {
      setIsLoadingDetail(false);
    }
  };

  // Function to handle PDF upload
  const handleAddPdf = (newEntry: any) => {
    setEntries(prevEntries => [newEntry, ...prevEntries]);
    // Remove this line as filteredEntries is computed, not a state variable
    // setFilteredEntries(prevEntries => [newEntry, ...prevEntries]);
  };

  // Helper to save learning progress to API
  const saveLearningProgress = async (entryId: string, updates: Partial<{
    flashcardsGenerated: boolean;
    conceptMapCreated: boolean;
    questionsAsked: number;
    completionPercentage: number;
  }>) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const current = learningProgress[entryId] || { flashcardsGenerated: false, conceptMapCreated: false, questionsAsked: 0, completionPercentage: 0, lastStudied: null };
      await fetch('/api/learning-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ entryId, ...current, ...updates }),
      });
    } catch (e) {
      console.error('Failed to persist progress', e);
    }
  };

  // AI Learning Feature Handlers
  const handleGenerateFlashcards = async (entry: any) => {
    toast({ title: "Generating Flashcards", description: `Creating smart flashcards from "${entry.title}"...` });

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const response = await fetch('/api/generate-flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ entryId: entry.id }),
      });

      if (!response.ok) throw new Error('Failed to generate flashcards');

      const { flashcards } = await response.json();
      const cards = flashcards[entry.id] || [];

      const newCompletion = Math.min((learningProgress[entry.id]?.completionPercentage || 0) + 30, 100);
      setLearningProgress(prev => ({
        ...prev,
        [entry.id]: { ...prev[entry.id], flashcardsGenerated: true, lastStudied: new Date(), completionPercentage: newCompletion }
      }));
      await saveLearningProgress(entry.id, { flashcardsGenerated: true, completionPercentage: newCompletion });

      setFlashcardModal({ open: true, entryTitle: entry.title || 'Untitled', cards, currentIndex: 0, showAnswer: false });
    } catch (error: any) {
      toast({ title: "Error generating flashcards", description: "Please try again later.", variant: "destructive" });
    }
  };

  const handleCreateConceptMap = async (entry: any) => {
    toast({ title: "Creating Concept Map", description: `Mapping concepts from "${entry.title}"...` });

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const response = await fetch('/api/create-concept-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ entryId: entry.id }),
      });

      if (!response.ok) throw new Error('Failed to create concept map');

      const { conceptMap } = await response.json();

      const newCompletion = Math.min((learningProgress[entry.id]?.completionPercentage || 0) + 25, 100);
      setLearningProgress(prev => ({
        ...prev,
        [entry.id]: { ...prev[entry.id], conceptMapCreated: true, lastStudied: new Date(), completionPercentage: newCompletion }
      }));
      await saveLearningProgress(entry.id, { conceptMapCreated: true, completionPercentage: newCompletion });

      setConceptMapModal({ open: true, entryTitle: entry.title || 'Untitled', data: conceptMap });
    } catch (error: any) {
      toast({ title: "Error creating concept map", description: "Please try again later.", variant: "destructive" });
    }
  };

  const handleAskAI = async (entry: any) => {
    setAskAIModal({ open: true, entry, question: '', answer: '', isLoading: false });
  };

  const handleAskAISubmit = async () => {
    if (!askAIModal.question.trim() || !askAIModal.entry) return;
    setAskAIModal(prev => ({ ...prev, isLoading: true, answer: '' }));

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const response = await fetch('/api/ask-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ entryId: askAIModal.entry.id, question: askAIModal.question }),
      });

      if (!response.ok) throw new Error('Failed to get answer');

      const { answer } = await response.json();

      const newQuestions = (learningProgress[askAIModal.entry.id]?.questionsAsked || 0) + 1;
      const newCompletion = Math.min((learningProgress[askAIModal.entry.id]?.completionPercentage || 0) + 10, 100);
      setLearningProgress(prev => ({
        ...prev,
        [askAIModal.entry.id]: { ...prev[askAIModal.entry.id], questionsAsked: newQuestions, lastStudied: new Date(), completionPercentage: newCompletion }
      }));
      await saveLearningProgress(askAIModal.entry.id, { questionsAsked: newQuestions, completionPercentage: newCompletion });

      setAskAIModal(prev => ({ ...prev, answer, isLoading: false }));
    } catch (error: any) {
      setAskAIModal(prev => ({ ...prev, isLoading: false }));
      toast({ title: "Error getting answer", description: "Please try again later.", variant: "destructive" });
    }
  };

  const handleTrackProgress = async (entry: any) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const current = learningProgress[entry.id];
      await fetch('/api/learning-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({
          entryId: entry.id,
          flashcardsGenerated: current?.flashcardsGenerated || false,
          conceptMapCreated: current?.conceptMapCreated || false,
          questionsAsked: current?.questionsAsked || 0,
          completionPercentage: current?.completionPercentage || 0,
        }),
      });

      toast({ title: "Progress Saved!", description: "Your learning progress has been saved." });
    } catch (error: any) {
      toast({ title: "Error saving progress", description: "Please try again later.", variant: "destructive" });
    }
  };

  // Quick action handler for preview cards
  const handleQuickAction = (action: string, entry: any) => {
    switch (action) {
      case 'flashcards':
        handleGenerateFlashcards(entry);
        break;
      case 'map':
        handleCreateConceptMap(entry);
        break;
      case 'ask':
        handleAskAI(entry);
        break;
      default:
        break;
    }
  };

  // Recommendation handlers
  const handleSelectRecommendedEntry = (entry: any) => {
    handleReadMore(entry);
  };

  const handleCreateLearningPath = (path: any) => {
    toast({
      title: "Learning Path Created!",
      description: `Starting "${path.title}" with ${path.entries.length} articles. This feature will be fully implemented soon.`,
    });
  };

  // Bulk operation handlers
  const handleBulkSelect = (entryId: string, isSelected: boolean) => {
    if (isSelected) {
      setSelectedEntries(prev => [...prev, entryId]);
    } else {
      setSelectedEntries(prev => prev.filter(id => id !== entryId));
    }
  };

  const handleSelectAll = () => {
    if (selectedEntries.length === filteredEntries.length) {
      setSelectedEntries([]);
    } else {
      setSelectedEntries(filteredEntries.map(entry => entry.id));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedEntries.length === 0) return;

    try {
      const { error } = await supabase
        .from('knowledgebase')
        .delete()
        .in('id', selectedEntries);

      if (error) throw error;

      setEntries(entries.filter(entry => !selectedEntries.includes(entry.id)));
      setSelectedEntries([]);
      setIsBulkMode(false);

      toast({
        title: "Entries removed",
        description: `${selectedEntries.length} entries have been removed from your knowledge base.`,
      });
    } catch (error: any) {
      console.error('Error deleting entries:', error);
      toast({
        title: "Error removing entries",
        description: "Failed to remove the entries. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleBulkGenerateFlashcards = async () => {
    if (selectedEntries.length === 0) return;

    toast({
      title: "Generating Flashcards",
      description: `Creating flashcards for ${selectedEntries.length} selected entries...`,
    });

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const response = await fetch('/api/generate-flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ bulk: true, entryIds: selectedEntries }),
      });

      if (!response.ok) throw new Error('Failed to generate flashcards');

      const { flashcards } = await response.json();
      const allCards = Object.values(flashcards).flat() as { question: string; answer: string }[];

      // Update progress for all selected entries
      setLearningProgress(prev => {
        const updated = { ...prev };
        for (const id of selectedEntries) {
          updated[id] = { ...updated[id], flashcardsGenerated: true, lastStudied: new Date(), completionPercentage: Math.min((updated[id]?.completionPercentage || 0) + 30, 100) };
        }
        return updated;
      });

      toast({
        title: "Bulk Flashcards Generated!",
        description: `${allCards.length} flashcards created for ${selectedEntries.length} entries.`,
      });

      if (allCards.length > 0) {
        setFlashcardModal({ open: true, entryTitle: `${selectedEntries.length} entries`, cards: allCards, currentIndex: 0, showAnswer: false });
      }

      setSelectedEntries([]);
      setIsBulkMode(false);
    } catch (error: any) {
      console.error('Error generating flashcards:', error);
      toast({
        title: "Error generating flashcards",
        description: "Failed to generate flashcards. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <AppLayout user={user}>
      <div className="container py-6 px-4 sm:px-6">
        <ActionToolbar />

        {/* Search Results Summary */}
        <SearchResultSummary
          totalResults={filteredEntries.length}
          searchQuery={debouncedSearchQuery}
          searchMethod={searchStats.searchMethod}
        />

        {isSearching && debouncedSearchQuery ? (
          <LoadingStates
            type="search"
            message="Searching your knowledge base..."
          />
        ) : filteredEntries.length === 0 ? (
          <EmptyState />
        ) : (
          <AnimatedWrapper animation="fadeIn" duration="normal">
            <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
              {filteredEntries.map((entry, index) => (
                <div key={entry.id} className="break-inside-avoid">
                  <AnimatedWrapper
                    animation="slideUp"
                    delay={index < 6 ? (['none', 'short', 'short', 'medium', 'medium', 'medium'] as const)[index] : 'none'}
                  >
                    <KnowledgeCard
                      entry={entry}
                      searchQuery={debouncedSearchQuery}
                      onReadMore={handleReadMore}
                      onDelete={handleDeleteEntry}
                      onBookmark={(id) => handleBookmarkEntry(id, !!(entry as any).is_bookmarked)}
                      isBookmarked={!!(entry as any).is_bookmarked}
                      getCategoryColor={getCategoryColor}
                      getCategoryColorValue={getCategoryColorValue}
                      isDeleting={deletingEntries.has(entry.id)}
                    />
                  </AnimatedWrapper>
                </div>
              ))}
            </div>
          </AnimatedWrapper>
        )}
      </div>

      {/* Flashcard Modal */}
      <Dialog open={flashcardModal.open} onOpenChange={(open) => setFlashcardModal(prev => ({ ...prev, open }))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Flashcards — {flashcardModal.entryTitle}</DialogTitle>
            <DialogDescription>
              Card {flashcardModal.currentIndex + 1} of {flashcardModal.cards.length}
            </DialogDescription>
          </DialogHeader>
          {flashcardModal.cards.length > 0 && (
            <div className="space-y-4">
              <div
                className="min-h-[120px] p-4 rounded-lg border-2 border-blue-200 bg-blue-50 cursor-pointer select-none"
                onClick={() => setFlashcardModal(prev => ({ ...prev, showAnswer: !prev.showAnswer }))}
              >
                <p className="text-sm text-blue-600 font-medium mb-2">
                  {flashcardModal.showAnswer ? 'Answer' : 'Question (click to reveal answer)'}
                </p>
                <p className="text-gray-800">
                  {flashcardModal.showAnswer
                    ? flashcardModal.cards[flashcardModal.currentIndex]?.answer
                    : flashcardModal.cards[flashcardModal.currentIndex]?.question}
                </p>
              </div>
              <div className="flex justify-between">
                <Button
                  variant="outline"
                  disabled={flashcardModal.currentIndex === 0}
                  onClick={() => setFlashcardModal(prev => ({ ...prev, currentIndex: prev.currentIndex - 1, showAnswer: false }))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={flashcardModal.currentIndex === flashcardModal.cards.length - 1}
                  onClick={() => setFlashcardModal(prev => ({ ...prev, currentIndex: prev.currentIndex + 1, showAnswer: false }))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Concept Map Modal */}
      <Dialog open={conceptMapModal.open} onOpenChange={(open) => setConceptMapModal(prev => ({ ...prev, open }))}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Concept Map — {conceptMapModal.entryTitle}</DialogTitle>
            <DialogDescription>
              {conceptMapModal.data?.nodes.length} concepts · {conceptMapModal.data?.edges.length} relationships
            </DialogDescription>
          </DialogHeader>
          {conceptMapModal.data && (
            <ConceptMapViewer data={conceptMapModal.data} />
          )}
        </DialogContent>
      </Dialog>

      {/* Ask AI Modal */}
      <Dialog open={askAIModal.open} onOpenChange={(open) => setAskAIModal(prev => ({ ...prev, open }))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Ask AI — {askAIModal.entry?.title}</DialogTitle>
            <DialogDescription>Ask any question about this knowledge base entry.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="Type your question..."
                value={askAIModal.question}
                onChange={(e) => setAskAIModal(prev => ({ ...prev, question: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && handleAskAISubmit()}
                disabled={askAIModal.isLoading}
              />
              <Button onClick={handleAskAISubmit} disabled={askAIModal.isLoading || !askAIModal.question.trim()}>
                {askAIModal.isLoading ? 'Thinking...' : 'Ask'}
              </Button>
            </div>
            {askAIModal.answer && (
              <div className="p-4 rounded-lg bg-green-50 border border-green-200">
                <p className="text-sm font-medium text-green-700 mb-1">Answer</p>
                <p className="text-gray-800 text-sm whitespace-pre-wrap">{askAIModal.answer}</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <PdfUploadDialog
        isOpen={isAddPdfOpen}
        onClose={() => setIsAddPdfOpen(false)}
        onUpload={handleTextImportEntryAdded}
      />

      <TextImportDialog
        isOpen={isImportTextOpen}
        onClose={() => setIsImportTextOpen(false)}
        onEntryAdded={handleTextImportEntryAdded}
      />

    </AppLayout>
  );
}
