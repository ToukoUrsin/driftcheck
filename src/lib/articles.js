// Real public articles on confluence.atlassian.com whose bug-state sentences Atlassian's public Jira contradicts.

// The first eight (found by the corpus scan, double-checked).
export const SAMPLE_ARTICLES = ['1688897318', '1822590851', '1346244792', '1319244667', '1108483872', '186515527', '951412236', '1416822839'];

// 40 from the wall (web/public/wall.json, liveStale): one per statement, across Jira, Jira Service Management,
// Confluence, Bitbucket, Bamboo and Crowd. Each was imported locally through the same code (Confluence Cloud's
// storage converter, then the KB check and the fixed-in note) on 2026-12-06: all 40 flagged, all notes placed.
export const WALL_ARTICLES = [
  '1688897318', // ADMINJIRASERVER112: Commonly asked CSV questions and known issues
  '1236437163', // JIRAKB: SQL equivalents for Issue Relations Integrity Check in Jira Data Center
  '1141983094', // JIRAKB: Troubleshooting why a Jira user did not receive a notification from a ticket while this us
  '1688896597', // ADMINJIRASERVER112: Migrating from Jira Cloud to Data Center applications
  '1018783640', // PORTFOLIOKB: Portfolio Plan is slow to interact with when loading many releases
  '1188764401', // JIRAKB: Periodic full reindex in Jira Data Center is not required
  '1123198452', // JIRAKB: Jira Data Center label performance grows slow linearly as Jira scales
  '815585925', // JIRAKB: Unable to find or add Calendar Gadget in Jira
  '1018764187', // JIRAKB: Microsoft Teams app disconnected in Jira
  '952604493', // JIRAKB: Comment with emoji fails to save with DataAccessException error in Jira server
  '1282250410', // JIRAKB: Searching for child or parent Issues using JQL functions report wrong results in Jira
  '1279066436', // JIRAKB: Restrict users to only see their assigned work items in Jira Cloud
  '1319244667', // JIRAKB: Can't delete status type in Jira Service Management Assets
  '1283492161', // JIRAKB: The JSM Mail Handler fails to be configured successfully when using Microsoft Graph API
  '1283686680', // JIRAKB: A Customer Notification was sent from an internal comment added to a JSM ticket
  '1236932630', // JIRAKB: How to troubleshoot common issues with SLAs?
  '1167820244', // JIRAKB: Resolve Issues with CSAT Surveys in Jira Service Management Cloud
  '1431241546', // JIRAKB: Assets discovery throws "Unhealthy. Invalid network message signature. Message is corrupte
  '1115677304', // DOC: Confluence 7.18 Upgrade Notes
  '1456345485', // DOC: Confluence 9.2 upgrade notes
  '949242294', // CONFKB: A space export contains multiple space objects and fails when importing into another Confl
  '735943076', // CONFKB: How to create a page break function in Confluence to control pagination in PDF exports
  '712638780', // CONFKB: Confluence Space or Site XML imported Page or Blog Creator is shown as Anonymous
  '1087525454', // CONF714: Configuring a datasource connection
  '1345620608', // MIGRATIONKB: Migrating Questions for Confluence App
  '213523970', // CONFKB: Inherited Page Restrictions Are Not Respected
  '987142819', // CONFKB: Jira Issues macros timeout in Confluence after 5 seconds
  '1021244744', // CONFKB: Using the Advanced Roadmaps for Jira in Confluence macro results in an "Update Jira's base
  '1822590851', // BITBUCKETSERVER104: HTTP access tokens
  '790630308', // BitbucketServerKB: How to diff arbitrary commits using REST API
  '1014277931', // BitbucketServerKB: This database is not supported on your current license when setting up Bitbucket DC with A
  '1064085143', // BitbucketServerKB: How is the approximate repository size calculated in Bitbucket Data Center?
  '1319573874', // BitbucketServerKB: Code Search Troubleshooting Guide for Bitbucket Data Center
  '1376027828', // BAMBOO0906: Using Perforce with Bamboo - limitations and workarounds
  '232554665', // BAMKB: Grails builder always append "-non-interactive" to commands
  '947177094', // BAMBOO0604: Integrating Bamboo with LDAP
  '1157172453', // BAMKB: Cannot delete an internal directory user in Bamboo with error - The user directory doesn't
  '1904149494', // crowd072: _Google Apps SSO Notes
  '402031510', // CROWD026: Supported Platforms
  '996647226', // CROWDKB: Unable to connect Crowd to Azure AD due to multi-factor authentication
];

export const ARTICLE_SETS = { sample: SAMPLE_ARTICLES, wall: WALL_ARTICLES };
