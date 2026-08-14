import logo from "../../assets/icons/adidas-logo.png";
import { IoLogoInstagram } from "react-icons/io";
import { RiFacebookBoxLine } from "react-icons/ri";
import { FaXTwitter } from "react-icons/fa6";
import { FaYoutube } from "react-icons/fa";

function Footer() {
  return (
    <footer className="bg-[#211d1e] text-white">
      <div className="max-w-7xl mx-auto px-8 py-12">
        {/* Logo */}
        <div className="flex justify-center mb-10">
          <img src={logo} alt="Adidas" className="w-12 invert" />
        </div>

        {/* Links */}
        <div className="grid grid-cols-5 gap-8">
          <div>
            <h3 className="text-lg font-bold uppercase">Info</h3>
            <ul className="mt-4 space-y-3 text-xs">
              <li>Terms and Conditions</li>
              <li>Cookies</li>
              <li>Privacy Policies</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold uppercase">Collections</h3>
            <ul className="mt-4 space-y-3 text-xs">
              <li>Ultraboost</li>
              <li>Confirmed</li>
              <li>NMD</li>
              <li>Originals</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold uppercase">Sports</h3>
            <ul className="mt-4 space-y-3 text-xs">
              <li>Football</li>
              <li>Basketball</li>
              <li>Running</li>
              <li>Training</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold uppercase">Support</h3>
            <ul className="mt-4 space-y-3 text-xs">
              <li>Customer</li>
              <li>F.A.Q.</li>
              <li>Shipping</li>
              <li>adiClub</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold uppercase">Follow Us</h3>

            <div className="flex gap-5 mt-5 text-2xl">
              <RiFacebookBoxLine />
              <FaYoutube />
              <IoLogoInstagram />
              <FaXTwitter />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
