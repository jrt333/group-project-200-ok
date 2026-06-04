import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Home from '../Pages/Home';
import Login from '../Pages/Login';
import Register from '../Pages/Register';
import About from '../Pages/About';
import FAQ from '../Shared/FAQ';
import Contact from '../Pages/Contact';
import Itinerary from '../Pages/Itinerary/Itinerary';
import ItineraryResultPage from '../Pages/Itinerary/ItineraryResultPage';
import ItineraryHistoryList from '../Pages/Itinerary/ItineraryHistoryList';
import PendingTaskList from '../Pages/TourGuide/PendingTaskList';
import InProgressTaskList from '../Pages/TourGuide/InProgressTaskList';
import CompletedTaskList from '../Pages/TourGuide/CompletedTaskList';
import PageNotFound from '../Pages/PageNotFound';
import ScrollToTop from '../utils/scrolltoTop';
import LandingPage from "../Pages/LandingPage";

import Profile from '../Pages/Profile/Profile';
import GuideProfile from '../Pages/GuideProfile/GuideProfile';


const Router = () => {
  return (
    <>
    <ScrollToTop />
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/about" element={<About />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      
      {/* 👇 游客个人主页 */}
      <Route path="/profile" element={<Profile />} />
      
      {/* 👇 导游个人主页 */}
      <Route path="/guide/profile" element={<GuideProfile />} />
      
      <Route path="/itinerary" element={<Itinerary />} />
      <Route path="/itinerary/result/:taskId" element={<ItineraryResultPage />} />
      <Route path="/itinerary/history" element={<ItineraryHistoryList />} />
      <Route path="/tour-guide/pending" element={<PendingTaskList />} />
      <Route path="/tour-guide/in-progress" element={<InProgressTaskList />} />
      <Route path="/tour-guide/completed" element={<CompletedTaskList />} />
      <Route path="/faq" element={<FAQ />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="*" element={<PageNotFound />} />
      <Route path="/landing" element={<LandingPage />} />
    </Routes></>
  );
};

export default Router;
