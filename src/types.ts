export type Role = 'Admin' | 'BOD' | 'Participant'

export type EventStatus =
  | 'Draft'
  | 'Published'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Completed'
  | 'Cancelled'

export type ClubEvent = {
  id: string
  title: string
  description: string
  date: string
  startTime: string
  endTime: string
  location: string
  category: string
  image: string
  maxParticipants: number
  registrationDeadline: string
  status: EventStatus
  isPaid?: boolean
  price?: number
}

export type Registration = {
  id: string
  eventId: string
  memberId: string
  name: string
  email: string
  registeredAt: string
  status: 'Confirmed' | 'Attended' | 'Cancelled'
  paymentMethod?: string
  paymentRef?: string
  paidAmount?: number
  paidAt?: string
}

export type Donation = {
  id: string
  name: string
  memberId?: string
  purpose: string
  amount: number
  date: string
  status: 'Received' | 'Pending'
  paymentMethod?: string
  paymentRef?: string
  paidAmount?: number
  paidAt?: string
}

export type AttendanceRecord = {
  id: string
  eventId: string
  registrationId: string
  memberId: string
  memberName: string
  date: string
  checkInTime: string
  status: 'Verified'
  method: 'QR' | 'Manual'
  verifiedBy: string
}

export type ClubFile = {
  id: string
  name: string
  type: string
  mimeType: string
  storagePath: string
  category: 'Notices' | 'Event Documents' | 'Club Guidelines' | 'Reports' | 'Other'
  uploadDate: string
  uploadedBy: string
  size: string
}

export type Notification = {
  id: string
  title: string
  detail: string
  timestamp: string
  read: boolean
  recipient: Role | 'All'
}

export type ActivityLogEntry = {
  id: string
  user: string
  action: string
  timestamp: string
}

export type Member = {
  id: string
  name: string
  email: string
  role: Role
  joined: string
  points: number
}

export type BoardPermission =
  | 'dashboard.view'
  | 'members.view'
  | 'events.view'
  | 'events.manage'
  | 'registrations.view'
  | 'registrations.manage'
  | 'attendance.view'
  | 'attendance.manage'
  | 'finance.view'
  | 'finance.manage'
  | 'documents.view'
  | 'documents.manage'
  | 'reports.view'
  | 'notifications.view'
  | 'notifications.manage'
  | 'activity.view'
  | 'technical.manage'
  | 'marketing.manage'
  | 'training.manage'
  | 'research.manage'

export type BoardMembership = {
  id: string
  profileId: string | null
  memberName: string
  email: string
  positionTitle: string
  displayOrder: number
  academicYear: string
  isActive: boolean
}

export type BoardAcademicYear = {
  academicYear: string
  isCurrent: boolean
}

export type BoardPositionPermission = {
  positionTitle: string
  permissionKey: BoardPermission
  isAllowed: boolean
}

export type ClubSnapshot = {
  events: ClubEvent[]
  registrations: Registration[]
  donations: Donation[]
  members: Member[]
  attendance: AttendanceRecord[]
  files: ClubFile[]
  notifications: Notification[]
  activityLog: ActivityLogEntry[]
}