export type CategoryType = string;
export const SKD_CATEGORIES = ['TWK', 'TIU', 'TKP'] as const;
export type RoleType = 'user' | 'admin';
export type SubscriptionType = 'TRIAL' | 'PRO' | 'EXPIRED' | 'FREE' | 'PREMIUM';
export type ContentTierType = 'FREE' | 'PREMIUM';
export type AttemptStatusType = 'IN_PROGRESS' | 'COMPLETED' | 'KELUAR';
export type DifficultyType = 'MUDAH' | 'SEDANG' | 'SULIT';
export type TryoutCategoryType = 'MANDIRI' | 'KELOMPOK';
export type ScoringModeType = 'SKD_BKN' | 'TOTAL_SCORE' | 'CUSTOM_SECTIONS';
export type GroupAccessModeType = 'TICKET_ONLY' | 'INCLUDED_IN_MEMBERSHIP' | 'MEMBER_DISCOUNT';
export type SubCategoryType = string;

export interface ProgramCategory {
  id: string;
  program_id: string;
  code: string;
  name: string;
  scoring_type: 'CORRECT_WRONG' | 'SCALE_POINTS';
  default_passing_score: number;
  sort_order: number;
}

export interface ScoringSectionConfig {
  category: string;
  label?: string;
  passing_score?: number;
  points_per_correct?: number;
  max_score?: number;
}

export interface PackageCategoryCountConfig {
  category: string;
  difficulty?: DifficultyType | 'ALL';
  count: number;
}

export interface PackageScoringConfig {
  passing_total?: number;
  max_total?: number;
  points_per_correct?: number;
  sections?: ScoringSectionConfig[];
  category_counts?: PackageCategoryCountConfig[];
}

export interface SectionScoreDetail {
  category: string;
  label: string;
  score: number;
  max_score: number;
  correct: number;
  total: number;
  passing_score: number;
  passed: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: RoleType;
  subscription_status: SubscriptionType;
  trial_ends_at?: string | null;
  created_at: string;
  whatsapp?: string;
  address?: string;
  province?: string;
  regency?: string;
  gender?: 'LAKI_LAKI' | 'PEREMPUAN';
}

export interface Material {
  id: string;
  title: string;
  slug: string;
  category: CategoryType;
  sub_category?: SubCategoryType | null;
  program_id?: string | null;
  content: string;
  created_at: string;
}

export interface Package {
  id: string;
  title: string;
  description: string | null;
  type: ContentTierType;
  category?: TryoutCategoryType;
  program_id?: string | null;
  scoring_mode?: ScoringModeType;
  scoring_config?: PackageScoringConfig | null;
  group_access_mode?: GroupAccessModeType;
  member_price?: number;
  duration_minutes: number;
  total_questions: number;
  passing_twk: number;
  passing_tiu: number;
  passing_tkp: number;
  start_time?: string | null;
  end_time?: string | null;
  price?: number;
  twk_mudah?: number;
  twk_sedang?: number;
  twk_sulit?: number;
  tiu_mudah?: number;
  tiu_sedang?: number;
  tiu_sulit?: number;
  tkp_mudah?: number;
  tkp_sedang?: number;
  tkp_sulit?: number;
  created_at: string;
}

export interface Question {
  id: string;
  question_text: string;
  category: CategoryType;
  sub_category?: SubCategoryType | null;
  program_id?: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e: string;
  correct_option: string | null; // Nullable for TKP
  scale_points: Record<string, number> | null; // E.g., {"A": 5, "B": 4, ...} for TKP
  explanation: string | null;
  image_url?: string | null;
  option_a_image_url?: string | null;
  option_b_image_url?: string | null;
  option_c_image_url?: string | null;
  option_d_image_url?: string | null;
  option_e_image_url?: string | null;
  explanation_image_url?: string | null;
  difficulty?: DifficultyType;
  type?: ContentTierType;
  material_id?: string | null;
  created_at: string;
  order_index?: number; // Junction info
}

export interface ExamAttempt {
  id: string;
  user_id: string;
  exam_id: string;
  status: AttemptStatusType;
  started_at: string;
  completed_at: string | null;
  score_twk: number;
  score_tiu: number;
  score_tkp: number;
  score_total: number;
  is_passed: boolean;
  section_scores?: Record<string, SectionScoreDetail> | null;
  created_at: string;
  packages?: Package; // Joined
}

export interface UserAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option: string | null;
  points_earned: number;
  order_index?: number;
  answered_at: string;
}

// CAT Session Store Interface
export interface CATState {
  attemptId: string | null;
  examId: string | null;
  questions: Question[];
  currentQuestionIndex: number;
  answers: Record<string, string>; // questionId -> selectedOption ('A' | 'B' | 'C' | 'D' | 'E')
  flaggedQuestions: Record<string, boolean>; // questionId -> isFlagged (ragu-ragu)
  timeLeft: number; // in seconds
  isActive: boolean;
  
  // Actions
  startExam: (attemptId: string, examId: string, questions: Question[], durationMinutes: number) => void;
  selectOption: (questionId: string, option: string) => void;
  toggleFlag: (questionId: string) => void;
  setCurrentQuestionIndex: (index: number) => void;
  tick: () => void;
  setTimeLeft: (time: number) => void;
  resetExam: () => void;
}

export type TransactionStatus = 'PENDING' | 'WAITING_CONFIRMATION' | 'SUCCESS' | 'FAILED';

export interface ManualBankAccountDetail {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  package_id: string | null;
  plan_id?: string | null;
  title: string;
  amount: number;
  status: TransactionStatus;
  payment_method: string;
  payment_detail?: string | null;
  bank_name?: string | null;
  voucher_code?: string | null;
  payment_proof_url?: string | null;
  sender_name?: string | null;
  sender_bank?: string | null;
  transfer_note?: string | null;
  submitted_at?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  admin_note?: string | null;
  discount_detail?: {
    base_price?: number;
    member_discount?: number;
    voucher_discount?: number;
    final_product_price?: number;
    transaction_fee?: number;
    unique_code?: number;
    manual_account?: ManualBankAccountDetail;
    payment_url?: string;
    duitku_reference?: string;
  } | null;
  created_at: string;
}

export interface Voucher {
  id: string;
  code: string;
  discount_percent: number;
  discount_nominal: number;
  valid_until: string | null;
  max_usages?: number | null;
  used_count?: number;
  applicable_plan_ids?: string[] | null;
  is_active: boolean;
  created_at: string;
}

export type ProgramGroupType = 'SKD' | 'SKB' | 'PPPK' | 'LAINNYA';
export type PlanScopeType = 'SELECTED_PROGRAMS' | 'GROUP_ALL_SKB' | 'ALL_PROGRAMS';
export type CommissionType = 'FIXED' | 'PERCENT';

export interface Program {
  id: string;
  code: string;
  name: string;
  group_type: ProgramGroupType;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface MembershipPlan {
  id: string;
  slug: string;
  name: string;
  badge_text: string | null;
  description: string | null;
  price: number;
  original_price: number | null;
  member_price: number | null;
  duration_days: number | null;
  scope_type: PlanScopeType;
  features: string[];
  commission_type: CommissionType;
  commission_value: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  programs?: Program[];
  membership_plan_programs?: Array<{
    program_id: string;
    programs?: { group_type?: string | null } | Array<{ group_type?: string | null }> | null;
  }>;
}

export interface PlanUpgradeDiscount {
  id: string;
  required_group_type: 'SKD' | 'SKB' | 'PPPK' | 'ANY' | null;
  required_plan_id: string | null;
  target_plan_id: string;
  discount_percent: number;
  discount_nominal: number;
  is_active: boolean;
}

export interface UserMembership {
  id: string;
  user_id: string;
  plan_id: string;
  transaction_id: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  starts_at: string;
  expires_at: string | null;
  created_at: string;
  membership_plans?: MembershipPlan;
}

export interface AffiliateCommission {
  id: string;
  referrer_id: string;
  referee_id: string;
  transaction_id: string;
  plan_id: string | null;
  amount: number;
  created_at: string;
}

export interface Affiliate {
  id: string;
  user_id: string;
  referral_code: string;
  balance: number;
  created_at: string;
}

export interface Referral {
  id: string;
  referrer_id: string;
  referee_id: string;
  commission_earned: number;
  created_at: string;
  profiles?: {
    full_name: string;
    email: string;
  };
}

export interface GraduationSurvey {
  id: string;
  user_id: string;
  is_graduated: boolean;
  target_agency: string;
  skd_score: number | null;
  feedback: string | null;
  created_at: string;
}

export interface Blog {
  id: string;
  title: string;
  slug: string;
  content: string;
  image_url?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserMaterialProgress {
  id: string;
  user_id: string;
  material_id: string;
  is_completed: boolean;
  completed_at: string | null;
  quiz_completed: boolean;
  quiz_score: number;
  created_at: string;
}

export type StudyActivityType = 'MATERI' | 'LATIHAN' | 'TRYOUT';

export interface StudyLog {
  id: string;
  user_id: string;
  activity_type: StudyActivityType;
  title: string | null;
  duration_seconds: number;
  created_at: string;
}

export type PayoutMethod = 'BANK_TRANSFER' | 'EWALLET';

export type WithdrawalStatus = 'PENDING' | 'PROCESSING' | 'PAID' | 'REJECTED';

export interface AffiliateWithdrawal {
  id: string;
  user_id: string;
  affiliate_id: string;
  amount: number;
  admin_fee: number;
  net_amount: number;
  payout_method: PayoutMethod;
  bank_or_provider: string;
  account_number: string;
  account_holder_name: string;
  status: WithdrawalStatus;
  admin_note: string | null;
  processed_by: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}




