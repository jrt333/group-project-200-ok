import express from 'express';
import { createContact, getAllContacts, getSingleContact } from '../controllers/contactController.js';
// import { verifyAdmin } from '../utils/verifyToken.js';
import { verifyUser } from '../utils/verifyToken.js';


const contactRoute = express.Router();

contactRoute.post('/' ,createContact);

// contactRoute.get('/:id',verifyAdmin, getSingleContact);

// contactRoute.get('/',verifyAdmin, getAllContacts);

contactRoute.get('/:id', verifyUser, getSingleContact);
contactRoute.get('/', verifyUser, getAllContacts);

export default contactRoute;
