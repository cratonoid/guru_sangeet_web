/**
 * Shree Guru Sangeet Vidyalaya
 * Student Enquiries + Online Faculty Applications
 *
 * Student submissions keep their existing POST/FormData flow.
 * Faculty submissions additionally save qualification documents
 * in a private Google Drive folder and record their links in Sheets.
 */

var SHEET = 'Leads';
var FACULTY_SHEET = 'Faculty';
var NOTIFY = 'ainallimath@gmail.com';

var FACULTY_UPLOAD_FOLDER_NAME = 'SGSV Faculty Qualification Documents';
var FACULTY_MAX_DOCUMENTS = 3;
var FACULTY_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per document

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

// New Faculty sheet layout. Existing historical columns are preserved;
// missing columns are appended automatically when the form is submitted.
var FACULTY_HEADERS = [
  'Date & Time',
  'Full Name',
'Date of Birth',
  'Email',
  'Mobile Number',
  'Country',
  'State',
  'District',
  'City',
  'Specialisation',
  'Qualifications',
  'Teaching Experience',
  'Teaching Languages',
  'Online Teaching Experience',
  'Availability',
  'Demo URL',
  'Qualification Documents',
  'Application Status',
  'Submitted From'
];

var FACULTY_FIELDS = [
  'name',
'Date of Birth',
  'email',
  'mobile',
  'country',
  'state',
  'district',
  'city',
  'specialisation',
  'qualifications',
  'experience',
  'languages',
  'onlineExperience',
  'availability',
  'demo',
  'source'
];


/**
 * Main submission receiver.
 * Existing student form submissions continue using the same parameters.
 */
function doPost(e) {
  var p = (e && e.parameter) || {};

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
 * Receives and stores online faculty applications and their documents.
 */
function submitFaculty(p) {
  var savedFiles = [];

  try {
    // Required application fields
    var required = [
      'name',
      'Date of Birth',
      'email',
      'mobile',
      'country',
      // State, District, City and documents are enforced by the new
      // website form, but remain optional here to support an older
      // browser tab during the deployment transition.
      'specialisation',
      'qualifications',
      'experience',
      'languages',
      'onlineExperience',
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

    // Prevent excessively long text fields
    for (var j = 0; j < FACULTY_FIELDS.length; j++) {
      var value = String(p[FACULTY_FIELDS[j]] || '');
      if (value.length > 2000) {
        return reply('error', 'One or more fields are too long.');
      }
    }

    // Validate the uploaded document payload before saving anything.
    var documents = parseFacultyDocuments_(p.qualificationDocumentsJson);

    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName(FACULTY_SHEET) ||
                book.insertSheet(FACULTY_SHEET);
    var headers = ensureFacultyHeaders_(sheet);

    // Save documents in the private folder owned by the deploying account.
    savedFiles = documents.length
      ? saveFacultyDocuments_(documents, p.name)
      : [];

    var documentLinks = savedFiles.map(function (file) {
      return file.name + ': ' + file.url;
    }).join('\n');

    // Build row values by header name. This preserves the existing sheet's
    // column order and leaves the old Expected Remuneration column blank.
var valuesByHeader = {
  'Date & Time': new Date(),
  'Full Name': p.name,
  'Date of Birth': p.dateOfBirth,
  'Email': p.email,
  'Mobile Number': p.mobile,
'Country': p.country,
   'State': p.state,
      'District': p.district,
      'City': p.city,
      'Specialisation': p.specialisation,
      'Qualifications': p.qualifications,
      'Teaching Experience': p.experience,
      'Teaching Languages': p.languages,
      'Online Teaching Experience': p.onlineExperience,
      'Availability': p.availability,
      'Demo URL': p.demo || '',
      'Qualification Documents': documentLinks,
      'Application Status': 'Pending',
      'Submitted From': p.source || ''
    };

    var row = headers.map(function (header) {
      if (!Object.prototype.hasOwnProperty.call(valuesByHeader, header)) {
        // Retain compatibility with the old Expected Remuneration column
        // and any other historical columns without moving old data.
        return '';
      }

      var cellValue = valuesByHeader[header];
      if (typeof cellValue === 'string' && /^[=+\-@\t\r]/.test(cellValue)) {
        cellValue = "'" + cellValue;
      }
      return cellValue;
    });

    sheet.appendRow(row);

    // Notification failure must not turn a saved application into a failure.
    if (NOTIFY) {
      try {
        notifyFaculty(headers, row, p.email);
      } catch (mailError) {
        console.error('Faculty notification failed: ' + mailError.message);
      }
    }

    return reply('success');

  } catch (err) {
    // Avoid leaving orphaned uploaded files if the spreadsheet write fails.
    trashFacultyFiles_(savedFiles);
    console.error('Faculty application failed: ' + err.message);
    return reply(
      'error',
      'We could not save the application and its documents. Please try again or contact the institute.'
    );
  }
}


/**
 * Ensures current Faculty columns exist without moving or deleting old data.
 * New columns are appended to the right of the existing columns.
 */
function ensureFacultyHeaders_(sheet) {
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.appendRow(FACULTY_HEADERS);
    sheet.getRange(1, 1, 1, FACULTY_HEADERS.length)
         .setFontWeight('bold');
    sheet.setFrozenRows(1);
    return FACULTY_HEADERS.slice();
  }

  var lastColumn = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  var changed = false;

  FACULTY_HEADERS.forEach(function (header) {
    if (headers.indexOf(header) === -1) {
      headers.push(header);
      changed = true;
    }
  });

  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  return headers;
}


/**
 * Parses and validates the Base64 document payload sent by main.js.
 */
function parseFacultyDocuments_(jsonText) {
  // New website form requires at least one document. Accept an empty
  // value server-side only for compatibility with already-open older
  // versions of the Faculty form during deployment.
  if (!jsonText) return [];

  var documents;
  try {
    documents = JSON.parse(jsonText);
  } catch (parseError) {
    throw new Error('The uploaded document information could not be read.');
  }

  if (!Array.isArray(documents) || documents.length < 1 ||
      documents.length > FACULTY_MAX_DOCUMENTS) {
    throw new Error('Upload between 1 and ' + FACULTY_MAX_DOCUMENTS + ' documents.');
  }

  var allowedTypes = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png'
  };

  return documents.map(function (document) {
    var originalName = String(document.name || '');
    var extension = originalName.split('.').pop().toLowerCase();
    var expectedMimeType = allowedTypes[extension];

    if (!expectedMimeType) {
      throw new Error('Only PDF, JPG, JPEG and PNG documents are accepted.');
    }

    if (document.mimeType && document.mimeType !== expectedMimeType) {
      throw new Error('The file type does not match its filename.');
    }

    var base64 = String(document.base64 || '');
    var maximumBase64Length = Math.ceil(FACULTY_MAX_FILE_BYTES * 4 / 3) + 8;

    if (!base64 || base64.length > maximumBase64Length) {
      throw new Error('Each qualification document must be 2 MB or smaller.');
    }

    var bytes;
    try {
      bytes = Utilities.base64Decode(base64);
    } catch (decodeError) {
      throw new Error('A qualification document could not be decoded.');
    }

    if (bytes.length < 1 || bytes.length > FACULTY_MAX_FILE_BYTES) {
      throw new Error('Each qualification document must be 2 MB or smaller.');
    }

    var safeName = originalName
      .replace(/[\\\\/:*?"<>|\u0000-\u001F]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);

    if (!safeName) safeName = 'qualification-document.' + extension;

    return {
      name: safeName,
      mimeType: expectedMimeType,
      bytes: bytes
    };
  });
}


/**
 * Gets or creates the private qualification-document folder.
 * The folder ID is stored in Script Properties for future submissions.
 */
function getFacultyUploadFolder_() {
  var properties = PropertiesService.getScriptProperties();
  var folderId = properties.getProperty('FACULTY_UPLOAD_FOLDER_ID');

  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (folderError) {
      console.error('Stored faculty upload folder is unavailable: ' + folderError.message);
      properties.deleteProperty('FACULTY_UPLOAD_FOLDER_ID');
    }
  }

  // Newly created Drive folders are private by default. Do not enable
  // public or link-sharing permissions for qualification documents.
  var folder = DriveApp.createFolder(FACULTY_UPLOAD_FOLDER_NAME);
  properties.setProperty('FACULTY_UPLOAD_FOLDER_ID', folder.getId());
  return folder;
}


/**
 * Saves validated applicant documents to Drive and returns file metadata.
 */
function saveFacultyDocuments_(documents, applicantName) {
  var folder = getFacultyUploadFolder_();
  var saved = [];

  try {
    documents.forEach(function (document) {
      var blob = Utilities.newBlob(
        document.bytes,
        document.mimeType,
        document.name
      );
      blob.setDescription(
        'Faculty qualification document submitted to Shree Guru Sangeet Vidyalaya.'
      );

      var file = folder.createFile(blob);
      saved.push({
        id: file.getId(),
        name: document.name,
        url: file.getUrl()
      });
    });

    return saved;

  } catch (saveError) {
    trashFacultyFiles_(saved);
    throw saveError;
  }
}


/**
 * Trashes files created by a failed application attempt.
 */
function trashFacultyFiles_(files) {
  (files || []).forEach(function (fileInfo) {
    try {
      if (fileInfo.id) {
        DriveApp.getFileById(fileInfo.id).setTrashed(true);
      }
    } catch (cleanupError) {
      console.error('Could not clean up an uploaded file: ' + cleanupError.message);
    }
  });
}


/**
 * Run manually once from the Apps Script editor to authorise Drive access
 * and create the private upload folder before deploying the updated web app.
 */
function setupFacultyUploadFolder() {
  var folder = getFacultyUploadFolder_();
  Logger.log('Faculty upload folder is ready.');
  Logger.log('Folder name: ' + folder.getName());
  Logger.log('Folder URL: ' + folder.getUrl());
  Logger.log('Folder ID: ' + folder.getId());
}


/**
 * Faculty application email notification.
 */
function notifyFaculty(headers, row, email) {
  var body = headers.map(function (header, index) {
    return header + ': ' + row[index];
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
