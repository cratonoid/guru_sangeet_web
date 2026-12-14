
/**
 * Shree Guru Sangeet Vidyalaya
 * Student Enquiries + Online Faculty Applications
 *
 * Both forms use the same Google Apps Script deployment
 * and the same Google spreadsheet.
 */

var SHEET = 'Leads';
var FACULTY_SHEET = 'Faculty';
var NOTIFY = 'ainallimath@gmail.com';

var HEADERS = [
  'Date & Time',
  'Student Name',
  'Email',
  'Mobile Number',
  'Course',
  'Course Type',
  'Language Learnt',
  'Previous Experience',
  'Submitted From'
];

var FIELDS = [
  'name', 'email', 'mobile', 'course',
  'certification', 'language', 'experience', 'source'
];

// Faculty application columns
var FACULTY_HEADERS = [
  'Date & Time',
  'Full Name',
  'Email',
  'Mobile Number',
  'Country',
  'Specialisation',
  'Qualifications',
  'Teaching Experience',
  'Teaching Languages',
  'Online Teaching Experience',
  'Availability',
  'Expected Remuneration',
  'Demo URL',
  'Application Status',
  'Submitted From'
];

var FACULTY_FIELDS = [
  'name',
  'email',
  'mobile',
  'country',
  'specialisation',
  'qualifications',
  'experience',
  'languages',
  'onlineExperience',
  'availability',
  'remuneration',
  'demo',
  'source'
];


/**
 * Main submission receiver.
 * Existing student forms continue working without modification.
 */
function doPost(e) {
  var p = e.parameter || {};

  // Spam protection
  if (p.website) return reply('success');

  // Route faculty applications separately
  if (p.formType === 'faculty') {
    return submitFaculty(p);
  }

  // Reject unknown form types
  if (p.formType && p.formType !== 'student') {
    return reply('error', 'Invalid application type.');
  }

  // Existing student submission process
  if (!p.name || !p.mobile) {
    return reply('error', 'Name and mobile number are required.');
  }

  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(SHEET) ||
              book.insertSheet(SHEET);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length)
         .setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  var row = [new Date()].concat(
    FIELDS.map(function (f) {
      return p[f] || '';
    })
  );

  sheet.appendRow(row);

  if (NOTIFY) notify(row);

  return reply('success');
}


/**
 * Receives and stores online faculty applications.
 */
function submitFaculty(p) {

  // Required field validation
  var required = [
    'name',
    'email',
    'mobile',
    'country',
    'specialisation',
    'qualifications',
    'experience',
    'languages',
    'availability'
  ];

  for (var i = 0; i < required.length; i++) {
    if (!String(p[required[i]] || '').trim()) {
      return reply(
        'error',
        'Please complete all required faculty application fields.'
      );
    }
  }

  // Basic email validation
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) {
    return reply('error', 'Please provide a valid email address.');
  }

  // Prevent excessively large submissions
  for (var j = 0; j < FACULTY_FIELDS.length; j++) {
    var value = String(p[FACULTY_FIELDS[j]] || '');

    if (value.length > 2000) {
      return reply('error', 'One or more fields are too long.');
    }
  }

  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(FACULTY_SHEET) ||
              book.insertSheet(FACULTY_SHEET);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(FACULTY_HEADERS);
    sheet.getRange(
      1, 1, 1, FACULTY_HEADERS.length
    ).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  // Protect spreadsheet cells from formula injection.
  var row = [new Date()].concat(
    FACULTY_FIELDS.map(function (f) {
      var value = String(p[f] || '').trim();

      if (/^[=+\-@\t\r]/.test(value)) {
        value = "'" + value;
      }

      return value;
    })
  );

  row.push('Pending');

  sheet.appendRow(row);

  // Faculty-specific notification
  if (NOTIFY) {
    try {
      notifyFaculty(row, p.email);
    } catch (err) {
      console.error('Faculty notification failed:', err);
    }
  }

  return reply('success');
}


/**
 * Faculty application email notification.
 */
function notifyFaculty(row, email) {
  var body = FACULTY_HEADERS.map(function (h, i) {
    return h + ': ' + row[i];
  }).join('\n');

  MailApp.sendEmail(
    NOTIFY,
    'New online faculty application — ' + row[1],
    body,
    {
      name: 'Shree Guru Sangeet Vidyalaya — Faculty Recruitment',
      replyTo: email
    }
  );
}


/**
 * Existing student enquiry notification.
 */
function notify(row) {
  var body = HEADERS.map(function (h, i) {
    return h + ': ' + row[i];
  }).join('\n');

  var options = {
    name: 'Shree Guru Sangeet Vidyalaya — Website'
  };

  if (row[2]) options.replyTo = row[2];

  MailApp.sendEmail(
    NOTIFY,
    'New course enquiry — ' + row[1],
    body,
    options
  );
}


/**
 * JSON response.
 */
function reply(result, message) {
  return ContentService
    .createTextOutput(JSON.stringify({
      result: result,
      message: message || ''
    }))
    .setMimeType(ContentService.MimeType.JSON);
}


/**
 * Browser test — confirms deployment is running.
 */
function doGet() {
  return reply('success', 'Lead endpoint is running.');
}


/**
 * Existing student test.
 */
function testSubmission() {
  Logger.log(doPost({
    parameter: {
      name: 'Test Student',
      email: 'test@example.com',
      mobile: '9110490540',
      course: 'Hindustani Vocal',
      certification: 'With Certification',
      language: 'Kannada',
      experience: 'Beginner',
      source: 'Manual test'
    }
  }).getContent());
}
