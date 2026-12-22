<Frame name="Tax preparation" w={816} h={1056} flex="col" p={48} gap={24} bg="#EDF3FA">
  <Frame name="Practice" w="fill" h="hug" flex="row" items="center" gap={16}>
    <Vector name="Check decoration?" w={48} h={48} bg="#164BB8" fillRule="evenodd" d="M0 0H48V48H0Z M7 25L12 20L21 29L36 11L41 16L21 39Z" />
    <Text name="Firm" w="fill" size={29} font="Inter" weight={700} color="#102947">Alder Street Accounting</Text>
  </Frame>
  <Frame name="Returns ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Services" w="fill" h="fill" flex="col" justify="center" gap={28}>
      <Text name="Service" w="fill" size={116} font="Space Grotesk" weight={700} lineHeight="98%" color="#164BB8">2026 tax preparation</Text>
      <Frame name="Fees" w="fill" h="hug" flex="col" gap={14}>
        <Rectangle name="Top rule" w="fill" h={3} bg="#102947" />
        <Frame name="Federal" w="fill" h="hug" flex="row" gap={12} items="center">
          <Text name="Federal filing" w="fill" size={40} font="Inter" weight={500} color="#102947">Federal return</Text>
          <Text name="Federal fee" w="fill" textAlign="right" size={40} font="Inter" weight={700} color="#102947">From $95</Text>
        </Frame>
        <Rectangle name="Middle rule" w="fill" h={2} bg="#A7B9D2" />
        <Frame name="State" w="fill" h="hug" flex="row" gap={12} items="center">
          <Text name="State filing" w="fill" size={40} font="Inter" weight={500} color="#102947">State return</Text>
          <Text name="State fee" w="fill" textAlign="right" size={40} font="Inter" weight={700} color="#102947">$35 extra</Text>
        </Frame>
        <Rectangle name="Bottom rule" w="fill" h={3} bg="#102947" />
      </Frame>
    </Frame>
    <Frame name="Appointments" w="fill" h="hug" flex="col" justify="center" p={36} gap={14} bg="#102947">
      <Text name="Booking" w="fill" size={38} font="Space Grotesk" weight={700} color="#9CF4DC">Call to book · (503) 555-0126</Text>
      <Text name="Office hours" w="fill" size={26} font="Inter" weight={500} color="#FFFFFF">Saturdays, Feb 6 to Apr 10 · 9 am to 3 pm</Text>
      <Text name="Address" w="fill" size={26} font="Inter" weight={500} color="#FFFFFF">218 Alder Street, Suite 4, Salem</Text>
    </Frame>
  </Frame>
</Frame>
